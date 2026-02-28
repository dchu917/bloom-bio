"""
Scrape ClinicalTrials.gov for all trials from the last 5 years.
Focused on fields relevant to biotech stock RL environment.

Uses the ClinicalTrials.gov REST API v2.
Paginates through all results using nextPageToken.
Saves raw JSON chunks + a final consolidated CSV.
"""

import requests
import json
import csv
import time
import os
from pathlib import Path
from datetime import datetime

BASE_URL = "https://clinicaltrials.gov/api/v2/studies"
DATA_DIR = Path(__file__).parent
RAW_DIR = DATA_DIR / "raw_json"
RAW_DIR.mkdir(exist_ok=True)

# Fields relevant for biotech stock RL
FIELDS = [
    "NCTId",
    "BriefTitle",
    "OfficialTitle",
    "OverallStatus",
    "WhyStopped",
    "HasResults",
    "StartDate",
    "StartDateType",
    "PrimaryCompletionDate",
    "PrimaryCompletionDateType",
    "CompletionDate",
    "CompletionDateType",
    "StudyFirstPostDate",
    "ResultsFirstPostDate",
    "LastUpdatePostDate",
    "StudyType",
    "Phase",
    "DesignAllocation",
    "DesignInterventionModel",
    "DesignMasking",
    "DesignPrimaryPurpose",
    "EnrollmentCount",
    "EnrollmentType",
    "LeadSponsorName",
    "LeadSponsorClass",
    "CollaboratorName",
    "Condition",
    "Keyword",
    "InterventionName",
    "InterventionType",
    "InterventionDescription",
    "PrimaryOutcomeMeasure",
    "PrimaryOutcomeTimeFrame",
    "SecondaryOutcomeMeasure",
    "ArmGroupLabel",
    "ArmGroupType",
    "EligibilityCriteria",
    "Gender",
    "MinimumAge",
    "MaximumAge",
    "HealthyVolunteers",
    "OrgStudyId",
    "BriefSummary",
]

PAGE_SIZE = 1000


def fetch_page(page_token=None):
    """Fetch one page of results from the API."""
    params = {
        "format": "json",
        "pageSize": PAGE_SIZE,
        "query.term": "AREA[StartDate]RANGE[01/01/2020,01/01/2026]",
        "countTotal": "true",
        "fields": "|".join(FIELDS),
    }
    if page_token:
        params["pageToken"] = page_token

    resp = requests.get(BASE_URL, params=params, timeout=60)
    resp.raise_for_status()
    return resp.json()


def flatten_study(study):
    """Flatten a nested study JSON into a flat dict for CSV."""
    row = {}
    proto = study.get("protocolSection", {})

    # Identification
    ident = proto.get("identificationModule", {})
    row["nct_id"] = ident.get("nctId", "")
    row["brief_title"] = ident.get("briefTitle", "")
    row["official_title"] = ident.get("officialTitle", "")
    row["org_study_id"] = ident.get("orgStudyIdInfo", {}).get("id", "")

    # Status
    status = proto.get("statusModule", {})
    row["overall_status"] = status.get("overallStatus", "")
    row["why_stopped"] = status.get("whyStopped", "")
    row["has_results"] = study.get("hasResults", False)

    start = status.get("startDateStruct", {})
    row["start_date"] = start.get("date", "")
    row["start_date_type"] = start.get("type", "")

    pcd = status.get("primaryCompletionDateStruct", {})
    row["primary_completion_date"] = pcd.get("date", "")
    row["primary_completion_date_type"] = pcd.get("type", "")

    comp = status.get("completionDateStruct", {})
    row["completion_date"] = comp.get("date", "")
    row["completion_date_type"] = comp.get("type", "")

    row["study_first_post_date"] = status.get("studyFirstSubmitDate", "")
    row["results_first_post_date"] = status.get("resultsFirstSubmitDate", "")
    row["last_update_post_date"] = status.get("lastUpdateSubmitDate", "")

    # Sponsor
    sponsor_mod = proto.get("sponsorCollaboratorsModule", {})
    lead = sponsor_mod.get("leadSponsor", {})
    row["lead_sponsor_name"] = lead.get("name", "")
    row["lead_sponsor_class"] = lead.get("class", "")
    collabs = sponsor_mod.get("collaborators", [])
    row["collaborator_names"] = "|".join(c.get("name", "") for c in collabs)

    # Design
    design = proto.get("designModule", {})
    row["study_type"] = design.get("studyType", "")
    phases = design.get("phases", [])
    row["phase"] = "|".join(phases) if phases else ""

    design_info = design.get("designInfo", {})
    row["design_allocation"] = design_info.get("allocation", "")
    row["design_intervention_model"] = design_info.get("interventionModel", "")
    masking = design_info.get("maskingInfo", {})
    row["design_masking"] = masking.get("masking", "")
    row["design_primary_purpose"] = design_info.get("primaryPurpose", "")

    enroll = design.get("enrollmentInfo", {})
    row["enrollment_count"] = enroll.get("count", "")
    row["enrollment_type"] = enroll.get("type", "")

    # Conditions
    cond_mod = proto.get("conditionsModule", {})
    row["conditions"] = "|".join(cond_mod.get("conditions", []))
    row["keywords"] = "|".join(cond_mod.get("keywords", []))

    # Interventions
    arms_mod = proto.get("armsInterventionsModule", {})
    interventions = arms_mod.get("interventions", [])
    row["intervention_names"] = "|".join(i.get("name", "") for i in interventions)
    row["intervention_types"] = "|".join(i.get("type", "") for i in interventions)
    row["intervention_descriptions"] = "|".join(
        (i.get("description", "") or "").replace("\n", " ") for i in interventions
    )

    arms = arms_mod.get("armGroups", [])
    row["arm_labels"] = "|".join(a.get("label", "") for a in arms)
    row["arm_types"] = "|".join(a.get("type", "") for a in arms if a.get("type"))

    # Outcomes
    outcomes = proto.get("outcomesModule", {})
    primary = outcomes.get("primaryOutcomes", [])
    row["primary_outcome_measures"] = "|".join(
        p.get("measure", "") for p in primary
    )
    row["primary_outcome_timeframes"] = "|".join(
        p.get("timeFrame", "") for p in primary
    )
    secondary = outcomes.get("secondaryOutcomes", [])
    row["secondary_outcome_measures"] = "|".join(
        s.get("measure", "") for s in secondary
    )

    # Eligibility
    elig = proto.get("eligibilityModule", {})
    row["gender"] = elig.get("sex", "")
    row["min_age"] = elig.get("minimumAge", "")
    row["max_age"] = elig.get("maximumAge", "")
    row["healthy_volunteers"] = elig.get("healthyVolunteers", "")
    row["eligibility_criteria"] = (elig.get("eligibilityCriteria", "") or "").replace("\n", " ")

    # Description
    desc = proto.get("descriptionModule", {})
    row["brief_summary"] = (desc.get("briefSummary", "") or "").replace("\n", " ")

    return row


def main():
    print(f"Starting scrape at {datetime.now().isoformat()}")
    print(f"Data dir: {DATA_DIR}")

    # Check for resume state
    resume_file = DATA_DIR / "resume_state.json"
    start_page = 0
    next_token = None
    all_count = 0

    if resume_file.exists():
        state = json.loads(resume_file.read_text())
        start_page = state["next_page"]
        next_token = state.get("next_token")
        all_count = state["total_scraped"]
        print(f"Resuming from page {start_page}, {all_count} studies already scraped")

    # First request to get total count
    if start_page == 0:
        print("Fetching first page to get total count...")
        data = fetch_page()
        total = data.get("totalCount", 0)
        studies = data.get("studies", [])
        next_token = data.get("nextPageToken")

        print(f"Total studies matching query: {total}")
        print(f"Estimated pages: {(total + PAGE_SIZE - 1) // PAGE_SIZE}")

        # Save raw JSON
        raw_path = RAW_DIR / f"page_000.json"
        raw_path.write_text(json.dumps(data, indent=2))

        all_count += len(studies)
        start_page = 1

        # Save resume state
        resume_file.write_text(json.dumps({
            "next_page": start_page,
            "next_token": next_token,
            "total_scraped": all_count,
            "total_expected": total,
        }))

        print(f"Page 0: {len(studies)} studies (total so far: {all_count})")

    # Paginate through remaining results
    page = start_page
    while next_token:
        try:
            data = fetch_page(page_token=next_token)
        except requests.exceptions.RequestException as e:
            print(f"Error on page {page}: {e}")
            print("Saving state and retrying in 30s...")
            time.sleep(30)
            try:
                data = fetch_page(page_token=next_token)
            except requests.exceptions.RequestException as e2:
                print(f"Retry failed: {e2}. Saving state and exiting.")
                resume_file.write_text(json.dumps({
                    "next_page": page,
                    "next_token": next_token,
                    "total_scraped": all_count,
                }))
                return

        studies = data.get("studies", [])
        next_token = data.get("nextPageToken")

        # Save raw JSON
        raw_path = RAW_DIR / f"page_{page:03d}.json"
        raw_path.write_text(json.dumps(data, indent=2))

        all_count += len(studies)
        print(f"Page {page}: {len(studies)} studies (total so far: {all_count})")

        # Save resume state
        resume_file.write_text(json.dumps({
            "next_page": page + 1,
            "next_token": next_token,
            "total_scraped": all_count,
        }))

        page += 1
        # Be polite to the API
        time.sleep(0.5)

    print(f"\nDone fetching! Total studies: {all_count}")
    print("Now building consolidated CSV...")

    # Build CSV from raw JSON files
    csv_path = DATA_DIR / "clinical_trials_2020_2025.csv"
    csv_fields = None
    row_count = 0

    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        writer = None
        for json_file in sorted(RAW_DIR.glob("page_*.json")):
            raw_data = json.loads(json_file.read_text())
            for study in raw_data.get("studies", []):
                row = flatten_study(study)
                if writer is None:
                    csv_fields = list(row.keys())
                    writer = csv.DictWriter(f, fieldnames=csv_fields)
                    writer.writeheader()
                writer.writerow(row)
                row_count += 1

    print(f"CSV written: {csv_path}")
    print(f"Total rows: {row_count}")
    print(f"Columns: {csv_fields}")

    # Clean up resume state
    if resume_file.exists():
        resume_file.unlink()

    print(f"\nFinished at {datetime.now().isoformat()}")


if __name__ == "__main__":
    main()
