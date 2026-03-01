"""Takes a URL, visits it with Playwright, and prints a JSON screenshot to stdout."""

import asyncio
import base64
import json
import sys


USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)


async def main(url: str) -> None:
    from playwright.async_api import async_playwright

    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        page = await browser.new_page(
            viewport={"width": 1280, "height": 900},
            user_agent=USER_AGENT,
        )
        try:
            await page.goto(url, wait_until="domcontentloaded", timeout=12000)
            await page.wait_for_timeout(2000)  # let images/styles settle
            screenshot = await page.screenshot(type="jpeg", quality=75)
            title = await page.title()
        except Exception as e:
            print(json.dumps({"error": str(e)}))
            await browser.close()
            return
        await browser.close()

    result = {
        "image_base64": base64.b64encode(screenshot).decode(),
        "title": title,
        "url": url,
    }
    print(json.dumps(result))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Usage: browse_screenshot.py <url>"}))
        sys.exit(1)
    asyncio.run(main(sys.argv[1]))
