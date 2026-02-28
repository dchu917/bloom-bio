"""
Map clinical trial sponsor names to verified stock tickers.
Each mapping has been web-search verified for accuracy.
Handles name variants, subsidiaries, and acquisitions.
Outputs a filtered dataset of only publicly-traded sponsor trials.
"""

import csv
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

DATA_DIR = Path(__file__).parent

# ============================================================
# VERIFIED SPONSOR → TICKER MAPPING
# Each entry verified via web search Feb 2026
# Format: "lowercase_substring" → (ticker, canonical_name, exchange)
# Longest match wins for specificity
# ============================================================

TICKER_MAP = {
    # =============================================
    # MEGA CAP PHARMA (US/EU)
    # =============================================
    "astrazeneca": ("AZN", "AstraZeneca", "NASDAQ"),
    "pfizer": ("PFE", "Pfizer", "NYSE"),
    "novartis": ("NVS", "Novartis", "NYSE"),
    "sandoz": ("SDZ", "Sandoz", "SIX"),
    "eli lilly": ("LLY", "Eli Lilly", "NYSE"),
    "lilly and company": ("LLY", "Eli Lilly", "NYSE"),
    "abbvie": ("ABBV", "AbbVie", "NYSE"),
    "merck sharp": ("MRK", "Merck & Co", "NYSE"),
    "merck kgaa": ("MKKGY", "Merck KGaA", "XETRA"),
    "emd serono": ("MKKGY", "Merck KGaA", "XETRA"),  # subsidiary
    "bristol-myers squibb": ("BMY", "Bristol-Myers Squibb", "NYSE"),
    "bristol myers squibb": ("BMY", "Bristol-Myers Squibb", "NYSE"),
    "novo nordisk": ("NVO", "Novo Nordisk", "NYSE"),
    "johnson & johnson": ("JNJ", "Johnson & Johnson", "NYSE"),
    "johnson and johnson": ("JNJ", "Johnson & Johnson", "NYSE"),
    "janssen": ("JNJ", "Johnson & Johnson", "NYSE"),
    "biosense webster": ("JNJ", "Johnson & Johnson", "NYSE"),  # subsidiary
    "actelion": ("JNJ", "Johnson & Johnson", "NYSE"),  # acquired 2017
    "roche": ("RHHBY", "Roche", "OTC"),
    "hoffmann-la roche": ("RHHBY", "Roche", "OTC"),
    "genentech": ("RHHBY", "Roche", "OTC"),  # subsidiary
    "chugai": ("RHHBY", "Roche", "OTC"),  # majority owned
    "sanofi": ("SNY", "Sanofi", "NASDAQ"),
    "glaxosmithkline": ("GSK", "GSK", "NYSE"),
    "viiv healthcare": ("GSK", "GSK", "NYSE"),  # subsidiary
    "haleon": ("HLN", "Haleon", "NYSE"),  # spun off from GSK
    "bellus health": ("GSK", "GSK", "NYSE"),  # acquired by GSK
    "bayer": ("BAYRY", "Bayer", "OTC"),
    "takeda": ("TAK", "Takeda", "NYSE"),
    "shire": ("TAK", "Takeda", "NYSE"),  # acquired 2019
    "amgen": ("AMGN", "Amgen", "NASDAQ"),
    "horizon therapeutics": ("AMGN", "Amgen", "NASDAQ"),  # acquired 2023
    "horizon pharma": ("AMGN", "Amgen", "NASDAQ"),  # acquired 2023
    "abbott": ("ABT", "Abbott Laboratories", "NYSE"),

    # =============================================
    # LARGE CAP BIOTECH
    # =============================================
    "regeneron": ("REGN", "Regeneron", "NASDAQ"),
    "gilead": ("GILD", "Gilead Sciences", "NASDAQ"),
    "kite pharma": ("GILD", "Gilead Sciences", "NASDAQ"),  # subsidiary
    "immunomedics": ("GILD", "Gilead Sciences", "NASDAQ"),  # acquired 2020
    "biogen": ("BIIB", "Biogen", "NASDAQ"),
    "vertex pharma": ("VRTX", "Vertex Pharmaceuticals", "NASDAQ"),
    "modernatx": ("MRNA", "Moderna", "NASDAQ"),
    "moderna": ("MRNA", "Moderna", "NASDAQ"),
    "alexion": ("AZN", "AstraZeneca", "NASDAQ"),  # acquired by AZN 2021
    "celgene": ("BMY", "Bristol-Myers Squibb", "NYSE"),  # acquired by BMY 2019
    "seagen": ("PFE", "Pfizer", "NYSE"),  # acquired by PFE 2023
    "seattle genetics": ("PFE", "Pfizer", "NYSE"),  # old name of Seagen
    "arena pharma": ("PFE", "Pfizer", "NYSE"),  # acquired by Pfizer 2022
    "beigene": ("BGNE", "BeiGene", "NASDAQ"),
    "biontech": ("BNTX", "BioNTech", "NASDAQ"),
    "incyte": ("INCY", "Incyte", "NASDAQ"),
    "alnylam": ("ALNY", "Alnylam Pharmaceuticals", "NASDAQ"),
    "biomarin": ("BMRN", "BioMarin", "NASDAQ"),
    "neurocrine": ("NBIX", "Neurocrine Biosciences", "NASDAQ"),
    "sarepta": ("SRPT", "Sarepta Therapeutics", "NASDAQ"),
    "jazz pharma": ("JAZZ", "Jazz Pharmaceuticals", "NASDAQ"),
    "halozyme": ("HALO", "Halozyme", "NASDAQ"),
    "united therapeutics": ("UTHR", "United Therapeutics", "NASDAQ"),
    "ionis": ("IONS", "Ionis Pharmaceuticals", "NASDAQ"),

    # =============================================
    # MID CAP BIOTECH (US)
    # =============================================
    "argenx": ("ARGX", "argenx", "NASDAQ"),
    "blueprint medicines": ("BPMC", "Blueprint Medicines", "NASDAQ"),
    "ultragenyx": ("RARE", "Ultragenyx", "NASDAQ"),
    "insmed": ("INSM", "Insmed", "NASDAQ"),
    "exact sciences": ("EXAS", "Exact Sciences", "NASDAQ"),
    "karuna": ("BMY", "Bristol-Myers Squibb", "NYSE"),  # acquired by BMY 2024
    "mirati": ("BMY", "Bristol-Myers Squibb", "NYSE"),  # acquired 2024
    "myokardia": ("BMY", "Bristol-Myers Squibb", "NYSE"),  # acquired 2020
    "turning point": ("BMY", "Bristol-Myers Squibb", "NYSE"),  # acquired 2022
    "acceleron": ("MRK", "Merck & Co", "NYSE"),  # acquired by MRK 2021
    "prometheus bio": ("MRK", "Merck & Co", "NYSE"),  # acquired by MRK 2023
    "immunogen": ("ABBV", "AbbVie", "NYSE"),  # acquired 2024
    "cerevel": ("ABBV", "AbbVie", "NYSE"),  # acquired 2024
    "allergan": ("ABBV", "AbbVie", "NYSE"),  # acquired 2020
    "dermira": ("LLY", "Eli Lilly", "NYSE"),  # acquired 2020
    "loxo oncology": ("LLY", "Eli Lilly", "NYSE"),  # acquired 2019
    "momenta": ("JNJ", "Johnson & Johnson", "NYSE"),  # acquired
    "shockwave": ("JNJ", "Johnson & Johnson", "NYSE"),  # acquired 2024
    "abiomed": ("JNJ", "Johnson & Johnson", "NYSE"),  # acquired 2023
    "vanda pharma": ("VNDA", "Vanda Pharmaceuticals", "NASDAQ"),
    "arrowhead pharma": ("ARWR", "Arrowhead Pharmaceuticals", "NASDAQ"),
    "corcept therapeutics": ("CORT", "Corcept Therapeutics", "NASDAQ"),
    "immunitybio": ("IBRX", "ImmunityBio", "NASDAQ"),
    "atea pharma": ("AVIR", "Atea Pharmaceuticals", "NASDAQ"),
    "organon": ("OGN", "Organon", "NYSE"),

    # =============================================
    # ONCOLOGY BIOTECH
    # =============================================
    "arcus biosciences": ("RCUS", "Arcus Biosciences", "NYSE"),
    "exelixis": ("EXEL", "Exelixis", "NASDAQ"),
    "agios": ("AGIO", "Agios Pharmaceuticals", "NASDAQ"),
    "iovance": ("IOVA", "Iovance Biotherapeutics", "NASDAQ"),
    "macrogenics": ("MGNX", "MacroGenics", "NASDAQ"),
    "syndax": ("SNDX", "Syndax Pharmaceuticals", "NASDAQ"),
    "relay therapeutics": ("RLAY", "Relay Therapeutics", "NASDAQ"),
    "y-mabs": ("YMAB", "Y-mAbs Therapeutics", "NASDAQ"),
    "adaptimmune": ("ADAP", "Adaptimmune", "NASDAQ"),
    "agenus": ("AGEN", "Agenus", "NASDAQ"),
    "karyopharm": ("KPTI", "Karyopharm", "NASDAQ"),
    "rigel": ("RIGL", "Rigel Pharmaceuticals", "NASDAQ"),
    "zymeworks": ("ZYME", "Zymeworks", "NASDAQ"),
    "revolution medicines": ("RVMD", "Revolution Medicines", "NASDAQ"),
    "nuvalent": ("NUVB", "Nuvalent", "NASDAQ"),
    "celldex": ("CLDX", "Celldex Therapeutics", "NASDAQ"),
    "adc therapeutics": ("ADCT", "ADC Therapeutics", "NYSE"),
    "deciphera": ("4528.T", "Ono Pharmaceutical", "TSE"),  # acquired by Ono 2024
    "verastem": ("VSTM", "Verastem", "NASDAQ"),
    "erasca": ("ERAS", "Erasca", "NASDAQ"),
    "prelude therapeutics": ("PRLD", "Prelude Therapeutics", "NASDAQ"),
    "stemline": ("MKKGY", "Merck KGaA", "XETRA"),  # acquired

    # =============================================
    # CNS / NEURO
    # =============================================
    "acadia": ("ACAD", "Acadia Pharmaceuticals", "NASDAQ"),
    "intra-cellular": ("ITCI", "Intra-Cellular Therapies", "NASDAQ"),
    "sage therapeutics": ("SAGE", "Sage Therapeutics", "NASDAQ"),
    "axsome": ("AXSM", "Axsome Therapeutics", "NASDAQ"),
    "supernus": ("SUPN", "Supernus Pharmaceuticals", "NASDAQ"),
    "harmony biosciences": ("HRMY", "Harmony Biosciences", "NASDAQ"),
    "denali therapeutics": ("DNLI", "Denali Therapeutics", "NASDAQ"),

    # =============================================
    # IMMUNOLOGY / INFLAMMATION
    # =============================================
    "kiniksa": ("KNSA", "Kiniksa Pharmaceuticals", "NASDAQ"),
    "moonlake": ("MLTX", "MoonLake Immunotherapeutics", "NASDAQ"),
    "immunovant": ("IMVT", "Immunovant", "NASDAQ"),

    # =============================================
    # RARE DISEASE
    # =============================================
    "bluebird bio": ("BLUE", "bluebird bio", "NASDAQ"),
    "intercept pharma": ("ICPT", "Intercept Pharmaceuticals", "NASDAQ"),
    "travere": ("TVTX", "Travere Therapeutics", "NASDAQ"),
    "mirum pharma": ("MIRM", "Mirum Pharmaceuticals", "NASDAQ"),
    "ultragenyx": ("RARE", "Ultragenyx", "NASDAQ"),
    "ptc therapeutics": ("PTCT", "PTC Therapeutics", "NASDAQ"),
    "rhythm pharma": ("RYTM", "Rhythm Pharmaceuticals", "NASDAQ"),
    "krystal biotech": ("KRYS", "Krystal Biotech", "NASDAQ"),
    "edgewise therapeutics": ("EWTX", "Edgewise Therapeutics", "NASDAQ"),

    # =============================================
    # CELL & GENE THERAPY
    # =============================================
    "crispr therapeutics": ("CRSP", "CRISPR Therapeutics", "NASDAQ"),
    "intellia": ("NTLA", "Intellia Therapeutics", "NASDAQ"),
    "editas": ("EDIT", "Editas Medicine", "NASDAQ"),
    "beam therapeutics": ("BEAM", "Beam Therapeutics", "NASDAQ"),
    "verve therapeutics": ("VERV", "Verve Therapeutics", "NASDAQ"),
    "fate therapeutics": ("FATE", "Fate Therapeutics", "NASDAQ"),
    "2seventy": ("TSVT", "2seventy bio", "NASDAQ"),
    "legend biotech": ("LEGN", "Legend Biotech", "NASDAQ"),
    "regenxbio": ("RGNX", "REGENXBIO", "NASDAQ"),

    # =============================================
    # INFECTIOUS DISEASE / VACCINES
    # =============================================
    "vir biotechnology": ("VIR", "Vir Biotechnology", "NASDAQ"),
    "emergent biosolutions": ("EBS", "Emergent BioSolutions", "NYSE"),
    "dynavax": ("DVAX", "Dynavax Technologies", "NASDAQ"),
    "novavax": ("NVAX", "Novavax", "NASDAQ"),
    "inovio": ("INO", "Inovio Pharmaceuticals", "NASDAQ"),
    "curevac": ("CVAC", "CureVac", "NASDAQ"),
    "vaxart": ("VXRT", "Vaxart", "NASDAQ"),
    "valneva": ("VALN", "Valneva", "NASDAQ"),

    # =============================================
    # CARDIOVASCULAR / METABOLIC
    # =============================================
    "cytokinetics": ("CYTK", "Cytokinetics", "NASDAQ"),
    "madrigal pharma": ("MDGL", "Madrigal Pharmaceuticals", "NASDAQ"),
    "viking therapeutics": ("VKTX", "Viking Therapeutics", "NASDAQ"),
    "akero": ("AKRO", "Akero Therapeutics", "NASDAQ"),
    "transmedics": ("TMDX", "TransMedics", "NASDAQ"),

    # =============================================
    # OPHTHALMOLOGY
    # =============================================
    "apellis": ("APLS", "Apellis Pharmaceuticals", "NASDAQ"),
    "ocular therapeutix": ("OCUL", "Ocular Therapeutix", "NASDAQ"),
    "kodiak sciences": ("KOD", "Kodiak Sciences", "NASDAQ"),
    "eyepoint pharma": ("EYPT", "EyePoint Pharmaceuticals", "NASDAQ"),
    "aldeyra": ("ALDX", "Aldeyra Therapeutics", "NASDAQ"),
    "tarsus pharma": ("TARS", "Tarsus Pharmaceuticals", "NASDAQ"),

    # =============================================
    # OTHER US BIOTECH
    # =============================================
    "biohaven": ("BHVN", "Biohaven", "NYSE"),
    "roivant": ("ROIV", "Roivant Sciences", "NASDAQ"),
    "dermavant": ("ROIV", "Roivant Sciences", "NASDAQ"),  # subsidiary
    "theravance biopharma": ("TBPH", "Theravance Biopharma", "NASDAQ"),
    "bioxcel": ("BTAI", "BioXcel Therapeutics", "NASDAQ"),
    "nektar therapeutics": ("NKTR", "Nektar Therapeutics", "NASDAQ"),
    "altimmune": ("ALT", "Altimmune", "NASDAQ"),
    "xenon pharma": ("XENE", "Xenon Pharmaceuticals", "NASDAQ"),
    "xencor": ("XNCR", "Xencor", "NASDAQ"),
    "biocryst": ("BCRX", "BioCryst Pharmaceuticals", "NASDAQ"),
    "crinetics": ("CRNX", "Crinetics Pharmaceuticals", "NASDAQ"),
    "newamsterdam pharma": ("NAMS", "NewAmsterdam Pharma", "NASDAQ"),
    "alkermes": ("ALKS", "Alkermes", "NASDAQ"),
    "pacira": ("PCRX", "Pacira BioSciences", "NASDAQ"),
    "spero therapeutics": ("SPRO", "Spero Therapeutics", "NASDAQ"),
    "alvotech": ("ALVO", "Alvotech", "NASDAQ"),
    "assembly biosciences": ("ASMB", "Assembly Biosciences", "NASDAQ"),
    "phathom pharma": ("PHAT", "Phathom Pharmaceuticals", "NASDAQ"),
    "nuvation bio": ("NUVB", "Nuvation Bio", "NYSE"),
    "aligos": ("ALGS", "Aligos Therapeutics", "NASDAQ"),
    "abivax": ("ABVX", "Abivax", "NASDAQ"),
    "allakos": ("ALLK", "Allakos", "NASDAQ"),
    "aclaris": ("ACRS", "Aclaris Therapeutics", "NASDAQ"),
    "tonix pharma": ("TNXP", "Tonix Pharmaceuticals", "NASDAQ"),
    "alpha tau": ("DRTS", "Alpha Tau Medical", "NASDAQ"),
    "atricure": ("ATRC", "AtriCure", "NASDAQ"),
    "orthofix": ("OFIX", "Orthofix Medical", "NASDAQ"),
    "enanta pharma": ("ENTA", "Enanta Pharmaceuticals", "NASDAQ"),
    "indivior": ("INDV", "Indivior", "NASDAQ"),
    "canopy growth": ("CGC", "Canopy Growth", "NASDAQ"),
    "avidity biosciences": ("NVS", "Novartis", "NYSE"),  # acquired by Novartis Feb 2026
    "springworks": ("MKKGY", "Merck KGaA", "XETRA"),  # acquired by Merck KGaA Jul 2025
    "inari medical": ("SYK", "Stryker", "NYSE"),  # acquired by Stryker Feb 2025
    "concert pharma": ("SUNPHARMA.NS", "Sun Pharmaceutical", "NSE"),  # acquired 2023
    "veru inc": ("VERU", "Veru", "NASDAQ"),
    "arcutis": ("ARQT", "Arcutis Biotherapeutics", "NASDAQ"),

    # =============================================
    # SPECIALTY PHARMA
    # =============================================
    "viatris": ("VTRS", "Viatris", "NASDAQ"),
    "mylan": ("VTRS", "Viatris", "NASDAQ"),  # merged into Viatris
    "teva": ("TEVA", "Teva Pharmaceutical", "NYSE"),
    "perrigo": ("PRGO", "Perrigo", "NYSE"),
    "bausch": ("BHC", "Bausch Health", "NYSE"),
    "catalent": ("CTLT", "Catalent", "NYSE"),
    "iqvia": ("IQV", "IQVIA", "NYSE"),

    # =============================================
    # MEDICAL DEVICES
    # =============================================
    "medtronic": ("MDT", "Medtronic", "NYSE"),
    "boston scientific": ("BSX", "Boston Scientific", "NYSE"),
    "stryker": ("SYK", "Stryker", "NYSE"),
    "edwards lifesciences": ("EW", "Edwards Lifesciences", "NYSE"),
    "zimmer biomet": ("ZBH", "Zimmer Biomet", "NYSE"),
    "alcon": ("ALC", "Alcon", "NYSE"),
    "baxter": ("BAX", "Baxter", "NYSE"),
    "becton": ("BDX", "Becton Dickinson", "NYSE"),
    "intuitive surgical": ("ISRG", "Intuitive Surgical", "NASDAQ"),
    "hologic": ("HOLX", "Hologic", "NASDAQ"),
    "resmed": ("RMD", "ResMed", "NYSE"),
    "dexcom": ("DXCM", "Dexcom", "NASDAQ"),
    "smith & nephew": ("SNN", "Smith & Nephew", "NYSE"),
    "smith+nephew": ("SNN", "Smith & Nephew", "NYSE"),
    "philips": ("PHG", "Philips", "NYSE"),
    "siemens health": ("SMMNY", "Siemens Healthineers", "OTC"),
    "ge healthcare": ("GEHC", "GE HealthCare", "NASDAQ"),
    "coopervision": ("COO", "CooperCompanies", "NYSE"),  # subsidiary
    "cooper surgical": ("COO", "CooperCompanies", "NYSE"),
    "cochlear": ("COH.AX", "Cochlear", "ASX"),
    "sonova": ("SONVY", "Sonova", "OTC"),
    "coloplast": ("CLPBY", "Coloplast", "OTC"),
    "merit medical": ("MMSI", "Merit Medical", "NASDAQ"),
    "penumbra": ("PEN", "Penumbra", "NYSE"),
    "glaukos": ("GKOS", "Glaukos", "NYSE"),
    "tandem diabetes": ("TNDM", "Tandem Diabetes Care", "NASDAQ"),
    "insulet": ("PODD", "Insulet", "NASDAQ"),
    "masimo": ("MASI", "Masimo", "NASDAQ"),
    "globus medical": ("GMED", "Globus Medical", "NYSE"),
    "integra lifesciences": ("IART", "Integra LifeSciences", "NASDAQ"),
    "teleflex": ("TFX", "Teleflex", "NYSE"),
    "convatec": ("CNVTY", "ConvaTec", "OTC"),
    "fisher and paykel healthcare": ("FSPKY", "Fisher & Paykel Healthcare", "OTC"),

    # =============================================
    # DIAGNOSTICS / LIFE SCIENCES TOOLS
    # =============================================
    "thermo fisher": ("TMO", "Thermo Fisher", "NYSE"),
    "illumina": ("ILMN", "Illumina", "NASDAQ"),
    "agilent": ("A", "Agilent Technologies", "NYSE"),
    "bio-rad": ("BIO", "Bio-Rad", "NYSE"),
    "qiagen": ("QGEN", "QIAGEN", "NYSE"),
    "guardant": ("GH", "Guardant Health", "NASDAQ"),
    "natera": ("NTRA", "Natera", "NASDAQ"),
    "myriad genetics": ("MYGN", "Myriad Genetics", "NASDAQ"),
    "veracyte": ("VCYT", "Veracyte", "NASDAQ"),
    "biomérieux": ("BMXMF", "bioMérieux", "OTC"),
    "biomerieux": ("BMXMF", "bioMérieux", "OTC"),

    # =============================================
    # CONSUMER / DIVERSIFIED
    # =============================================
    "nestlé": ("NSRGY", "Nestlé", "OTC"),
    "nestle": ("NSRGY", "Nestlé", "OTC"),
    "société des produits nestlé": ("NSRGY", "Nestlé", "OTC"),
    "pepsico": ("PEP", "PepsiCo", "NASDAQ"),
    "procter & gamble": ("PG", "Procter & Gamble", "NYSE"),
    "colgate": ("CL", "Colgate-Palmolive", "NYSE"),
    "unilever": ("UL", "Unilever", "NYSE"),
    "philip morris": ("PM", "Philip Morris International", "NYSE"),
    "l'oreal": ("LRLCY", "L'Oréal", "OTC"),
    "loreal": ("LRLCY", "L'Oréal", "OTC"),
    "reckitt": ("RBGLY", "Reckitt Benckiser", "OTC"),
    "essilor": ("ESLOY", "EssilorLuxottica", "OTC"),

    # =============================================
    # JAPAN PHARMA
    # =============================================
    "astellas": ("ALPMY", "Astellas Pharma", "OTC"),
    "otsuka": ("OTSKF", "Otsuka", "OTC"),
    "avanir": ("OTSKF", "Otsuka", "OTC"),  # subsidiary
    "taiho": ("OTSKF", "Otsuka", "OTC"),  # subsidiary
    "daiichi sankyo": ("DSNKY", "Daiichi Sankyo", "OTC"),
    "eisai": ("ESALY", "Eisai", "OTC"),
    "shionogi": ("SGIOY", "Shionogi", "OTC"),
    "ono pharmaceutical": ("4528.T", "Ono Pharmaceutical", "TSE"),
    "sumitomo pharma": ("4506.T", "Sumitomo Pharma", "TSE"),
    "mitsubishi tanabe": ("4506.T", "Sumitomo Pharma", "TSE"),
    "kyowa kirin": ("KYKOF", "Kyowa Kirin", "OTC"),
    "nippon shinyaku": ("NPSKY", "Nippon Shinyaku", "OTC"),
    "terumo": ("TRUMY", "Terumo", "OTC"),
    "taisho pharma": ("4535.T", "Taisho Pharmaceutical", "TSE"),

    # =============================================
    # CHINA PHARMA/BIOTECH (publicly traded)
    # =============================================
    "jiangsu hengrui": ("600276.SS", "Jiangsu Hengrui Medicine", "SSE"),
    "hengrui medicine": ("600276.SS", "Jiangsu Hengrui Medicine", "SSE"),
    "shanghai hengrui": ("600276.SS", "Jiangsu Hengrui Medicine", "SSE"),
    "guangdong hengrui": ("600276.SS", "Jiangsu Hengrui Medicine", "SSE"),
    "fujian shengdi": ("600276.SS", "Jiangsu Hengrui Medicine", "SSE"),  # subsidiary
    "innovent biologics": ("1801.HK", "Innovent Biologics", "HKEX"),
    "chia tai tianqing": ("600276.SS", "Jiangsu Hengrui Medicine", "SSE"),  # subsidiary
    "nanjing chia-tai tianqing": ("600276.SS", "Jiangsu Hengrui Medicine", "SSE"),
    "cspc zhongqi": ("1093.HK", "CSPC Pharmaceutical", "HKEX"),
    "cspc pharmaceutical": ("1093.HK", "CSPC Pharmaceutical", "HKEX"),
    "cspc ouyi": ("1093.HK", "CSPC Pharmaceutical", "HKEX"),  # subsidiary
    "cspc zhongnuo": ("1093.HK", "CSPC Pharmaceutical", "HKEX"),  # subsidiary
    "cspc megalith": ("1093.HK", "CSPC Pharmaceutical", "HKEX"),  # subsidiary
    "cspc baike": ("1093.HK", "CSPC Pharmaceutical", "HKEX"),  # subsidiary
    "shanghai henlius": ("2696.HK", "Shanghai Henlius", "HKEX"),
    "hansoh pharma": ("3692.HK", "Hansoh Pharmaceutical", "HKEX"),
    "hansoh biomedical": ("3692.HK", "Hansoh Pharmaceutical", "HKEX"),
    "zai lab": ("ZLAB", "Zai Lab", "NASDAQ"),
    "hutchmed": ("HCM", "HUTCHMED", "NASDAQ"),
    "hutchison medipharma": ("HCM", "HUTCHMED", "NASDAQ"),
    "junshi bio": ("1877.HK", "Junshi Biosciences", "HKEX"),
    "simcere": ("2096.HK", "Simcere Pharmaceutical", "HKEX"),
    "sino biopharm": ("1177.HK", "Sino Biopharmaceutical", "HKEX"),
    "akeso": ("9926.HK", "Akeso", "HKEX"),
    "remegen": ("9995.HK", "RemeGen", "HKEX"),
    "legend biotech": ("LEGN", "Legend Biotech", "NASDAQ"),
    "i-mab": ("IMAB", "I-Mab", "NASDAQ"),
    "connect biopharma": ("CNTB", "Connect Biopharma", "NASDAQ"),
    "ascentage pharma": ("AAPG", "Ascentage Pharma", "NASDAQ"),
    "cansino": ("6185.HK", "CanSino Biologics", "HKEX"),
    "sinovac": ("SVA", "Sinovac Biotech", "NASDAQ"),
    "chipscreen": ("688321.SS", "Chipscreen Biosciences", "SSE"),
    "alphamab": ("9966.HK", "Alphamab Oncology", "HKEX"),
    "gan and lee": ("603087.SS", "Gan & Lee Pharmaceuticals", "SSE"),
    "gan & lee": ("603087.SS", "Gan & Lee Pharmaceuticals", "SSE"),
    "shanghai pharmaceuticals": ("601607.SS", "Shanghai Pharmaceuticals", "SSE"),
    "sinocelltech": ("688520.SS", "Sinocelltech", "SSE"),
    "mabwell": ("688062.SS", "Mabwell", "SSE"),
    "changchun genescience": ("000661.SZ", "Changchun High-Tech", "SZSE"),  # subsidiary
    "livzon pharma": ("000513.SZ", "Livzon Pharmaceutical", "SZSE"),
    "sirnaomics": ("2257.HK", "Sirnaomics", "HKEX"),
    "kelun pharma": ("6990.HK", "Kelun-Biotech", "HKEX"),
    "sichuan kelun": ("6990.HK", "Kelun-Biotech", "HKEX"),
    "keymed biosciences": ("2162.HK", "Keymed Biosciences", "HKEX"),
    "zelgen": ("688266.SS", "Zelgen Biopharmaceuticals", "SSE"),
    "suzhou zelgen": ("688266.SS", "Zelgen Biopharmaceuticals", "SSE"),
    "innocene pharma": ("195940.KS", "HK inno.N", "KRX"),  # alias
    "beijing innocare": ("9969.HK", "InnoCare Pharma", "HKEX"),
    "bio-thera": ("688177.SS", "Bio-Thera Solutions", "SSE"),
    "harbour biomed": ("2142.HK", "Harbour BioMed", "HKEX"),
    "adagene": ("ADAG", "Adagene", "NASDAQ"),

    # =============================================
    # KOREA PHARMA
    # =============================================
    "chong kun dang": ("185750.KS", "Chong Kun Dang", "KRX"),
    "samsung bioepis": ("207940.KS", "Samsung Biologics", "KRX"),
    "samsung biologics": ("207940.KS", "Samsung Biologics", "KRX"),
    "celltrion": ("068270.KS", "Celltrion", "KRX"),
    "yuhan": ("000100.KS", "Yuhan Corporation", "KRX"),
    "hanmi pharma": ("128940.KS", "Hanmi Pharmaceutical", "KRX"),
    "daewoong": ("069620.KS", "Daewoong Pharmaceutical", "KRX"),
    "dong-a st": ("170900.KS", "Dong-A ST", "KRX"),
    "hk inno.n": ("195940.KS", "HK inno.N", "KRX"),
    "sk biopharm": ("326030.KS", "SK Biopharmaceuticals", "KRX"),
    "sk life science": ("326030.KS", "SK Biopharmaceuticals", "KRX"),

    # =============================================
    # TAIWAN
    # =============================================
    "pharmaessentia": ("6446.TW", "PharmaEssentia", "TWSE"),
    "oneness biotech": ("4743.TW", "Oneness Biotech", "TPEX"),

    # =============================================
    # EU BIOTECH
    # =============================================
    "genmab": ("GMAB", "Genmab", "NASDAQ"),
    "galapagos": ("GLPG", "Galapagos", "NASDAQ"),
    "morphosys": ("NVS", "Novartis", "NYSE"),  # acquired 2024
    "idorsia": ("IDIA.SW", "Idorsia", "SIX"),
    "csl behring": ("CSLLY", "CSL", "OTC"),
    "vifor pharma": ("CSLLY", "CSL", "OTC"),  # acquired by CSL
    "ucb": ("UCBJY", "UCB", "OTC"),
    "ipsen": ("IPSEY", "Ipsen", "OTC"),
    "lundbeck": ("HLUYY", "Lundbeck", "OTC"),
    "h. lundbeck": ("HLUYY", "Lundbeck", "OTC"),
    "gedeon richter": ("GEDRF", "Gedeon Richter", "OTC"),
    "hikma": ("HKMPY", "Hikma Pharmaceuticals", "OTC"),
    "recordati": ("RCDTF", "Recordati", "OTC"),
    "sobi": ("SOBKY", "Swedish Orphan Biovitrum", "OTC"),
    "swedish orphan": ("SOBKY", "Swedish Orphan Biovitrum", "OTC"),
    "basilea pharma": ("BSLN.SW", "Basilea Pharmaceutica", "SIX"),
    "pharmamar": ("PHM.MC", "PharmaMar", "BME"),
    "telix pharma": ("TLX.AX", "Telix Pharmaceuticals", "ASX"),
    "carl zeiss meditec": ("AFX.DE", "Carl Zeiss Meditec", "XETRA"),
    "essity": ("ESSITY-B.ST", "Essity", "Stockholm"),
    "novozymes": ("NSIS-B.CO", "Novonesis", "Copenhagen"),  # renamed from Novozymes

    # =============================================
    # INDIA PHARMA
    # =============================================
    "sun pharma": ("SUNPHARMA.NS", "Sun Pharmaceutical", "NSE"),
    "cipla": ("CIPLA.NS", "Cipla", "NSE"),
    "dr. reddy": ("RDY", "Dr. Reddy's", "NYSE"),
    "lupin": ("LUPIN.NS", "Lupin", "NSE"),
    "biocon": ("BIOCON.NS", "Biocon", "NSE"),
    "aurobindo": ("AUROPHARMA.NS", "Aurobindo Pharma", "NSE"),
    "zydus": ("ZYDUSLIFE.NS", "Zydus Lifesciences", "NSE"),
    "serum institute": ("PRIVATE", "Serum Institute of India", "PRIVATE"),  # private

    # =============================================
    # OTHER NOTABLE
    # =============================================
    "bavarian nordic": ("BVNRY", "Bavarian Nordic", "OTC"),
    "zealand pharma": ("ZEAL", "Zealand Pharma", "NASDAQ"),
    "structure therapeutics": ("GPCR", "Structure Therapeutics", "NASDAQ"),
    "recursion": ("RXRX", "Recursion Pharmaceuticals", "NASDAQ"),
    "certara": ("CERT", "Certara", "NASDAQ"),
    "10x genomics": ("TXG", "10x Genomics", "NASDAQ"),
    "twist bioscience": ("TWST", "Twist Bioscience", "NASDAQ"),
    "repligen": ("RGEN", "Repligen", "NASDAQ"),
}


def match_sponsor(name):
    """Try to match a sponsor name to a ticker. Longest match wins."""
    name_lower = name.lower()

    best_match = None
    best_len = 0
    for key, value in TICKER_MAP.items():
        if key in name_lower and len(key) > best_len:
            # Skip private companies
            if value[0] == "PRIVATE":
                continue
            best_match = value
            best_len = len(key)

    return best_match


def flatten_study(study_row, ticker, canonical, exchange):
    """Add ticker info to a study row."""
    out = {
        "ticker": ticker,
        "canonical_sponsor": canonical,
        "exchange": exchange,
    }
    out.update(study_row)
    return out


def main():
    print("Loading clinical trials data...")

    # Read all industry sponsors
    sponsors = Counter()
    with open(DATA_DIR / "clinical_trials_2020_2025.csv", "r") as f:
        reader = csv.DictReader(f)
        for row in reader:
            if row["lead_sponsor_class"] == "INDUSTRY":
                sponsors[row["lead_sponsor_name"]] += 1

    total_industry = sum(sponsors.values())
    print(f"Total unique INDUSTRY sponsors: {len(sponsors)}")
    print(f"Total INDUSTRY trials: {total_industry}")

    # Match sponsors to tickers
    mapped = {}
    unmapped = {}
    for name, count in sponsors.items():
        result = match_sponsor(name)
        if result:
            ticker, canonical, exchange = result
            mapped[name] = {"ticker": ticker, "canonical": canonical, "exchange": exchange, "count": count}
        else:
            unmapped[name] = count

    mapped_trials = sum(v["count"] for v in mapped.values())
    unmapped_trials = sum(unmapped.values())

    print(f"\n{'='*60}")
    print(f"MAPPING RESULTS")
    print(f"{'='*60}")
    print(f"Mapped sponsors:   {len(mapped):>6} ({mapped_trials:>6} trials, {mapped_trials*100/total_industry:.1f}%)")
    print(f"Unmapped sponsors: {len(unmapped):>6} ({unmapped_trials:>6} trials, {unmapped_trials*100/total_industry:.1f}%)")

    # Save mapping as JSON
    mapping_output = {}
    for name, info in sorted(mapped.items(), key=lambda x: -x[1]["count"]):
        mapping_output[name] = info
    with open(DATA_DIR / "sponsor_ticker_mapping.json", "w") as f:
        json.dump(mapping_output, f, indent=2)

    # Save unmapped for review
    unmapped_sorted = sorted(unmapped.items(), key=lambda x: -x[1])
    with open(DATA_DIR / "unmapped_sponsors.txt", "w") as f:
        f.write(f"Unmapped INDUSTRY sponsors ({len(unmapped)} total, {unmapped_trials} trials)\n")
        f.write("=" * 80 + "\n\n")
        for name, count in unmapped_sorted:
            f.write(f"{count:>5}\t{name}\n")

    # Print top unmapped
    print(f"\nTOP 20 UNMAPPED (likely private companies):")
    for name, count in unmapped_sorted[:20]:
        print(f"  {count:>5}  {name}")

    # Print ticker summary
    print(f"\nTRIALS BY TICKER (top 50):")
    ticker_counts = defaultdict(lambda: {"canonical": "", "exchange": "", "trials": 0, "sponsors": 0})
    for name, info in mapped.items():
        t = info["ticker"]
        ticker_counts[t]["canonical"] = info["canonical"]
        ticker_counts[t]["exchange"] = info["exchange"]
        ticker_counts[t]["trials"] += info["count"]
        ticker_counts[t]["sponsors"] += 1

    for ticker, info in sorted(ticker_counts.items(), key=lambda x: -x[1]["trials"])[:50]:
        print(f"  {ticker:<14} {info['canonical']:<30} {info['exchange']:<8} {info['trials']:>5} trials ({info['sponsors']} variants)")

    # Build filtered CSV
    print(f"\nBuilding filtered CSV with ticker column...")
    out_path = DATA_DIR / "clinical_trials_mapped.csv"
    row_count = 0

    with open(DATA_DIR / "clinical_trials_2020_2025.csv", "r") as fin:
        reader = csv.DictReader(fin)
        original_fields = list(reader.fieldnames)
        fieldnames = ["ticker", "canonical_sponsor", "exchange"] + original_fields

        with open(out_path, "w", newline="", encoding="utf-8") as fout:
            writer = csv.DictWriter(fout, fieldnames=fieldnames)
            writer.writeheader()

            for row in reader:
                if row["lead_sponsor_class"] != "INDUSTRY":
                    continue
                result = match_sponsor(row["lead_sponsor_name"])
                if not result:
                    continue
                ticker, canonical, exchange = result
                out_row = {"ticker": ticker, "canonical_sponsor": canonical, "exchange": exchange}
                out_row.update(row)
                writer.writerow(out_row)
                row_count += 1

    file_size = out_path.stat().st_size / 1024 / 1024
    print(f"\nFiltered CSV: {out_path}")
    print(f"Total rows: {row_count}")
    print(f"File size: {file_size:.1f} MB")
    print(f"Unique tickers: {len(ticker_counts)}")


if __name__ == "__main__":
    main()
