import asyncio, subprocess, time
from playwright.async_api import async_playwright
srv = subprocess.Popen(["python3","-m","http.server","8765","-d","/home/claude/pwsmobile"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={"width":390,"height":844})
        errs=[]
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto("http://localhost:8765/index.html")
        await pg.wait_for_selector("#tutorialDialog[open]")
        await pg.screenshot(path="s1_tuto.png")
        await pg.click("#tutoSkip")
        await pg.click("#loadStarterDbBtn")
        # Storylines
        await pg.click('[data-tab="universe"]')
        await pg.click('[data-utab="story"]')
        n = await pg.locator(".story-go").count(); print("storylines", n)
        await pg.screenshot(path="s2_story.png")
        if n: await pg.locator(".story-go").first.click()
        # Booking
        await pg.click('[data-tab="booking"]')
        await pg.click("#autoBookShowBtn")
        await pg.wait_for_selector("#bookingInsights:not(.hidden)")
        print("insights:", (await pg.inner_text("#bookingInsights"))[:300].replace("\n"," | "))
        await pg.screenshot(path="s3_booking.png", full_page=True)
        await pg.click("#runShowBtn")
        await pg.wait_for_selector("#reportDialog[open]")
        await pg.screenshot(path="s4_report_intro.png")
        await pg.click("#rpNext"); await pg.wait_for_timeout(2500)
        await pg.screenshot(path="s5_report_seg.png")
        for _ in range(12):
            if (await pg.inner_text("#rpNext")) == "Fermer": break
            await pg.click("#rpNext"); await pg.wait_for_timeout(300)
        await pg.wait_for_timeout(1300)
        await pg.screenshot(path="s6_report_sum.png")
        print("final btn:", await pg.inner_text("#rpNext"))
        await pg.click("#rpNext")
        # Gestion
        await pg.click('[data-tab="federation"]')
        if await pg.locator(".sp-sign").count(): await pg.locator(".sp-sign").first.click()
        await pg.click(".ct-neg >> nth=0")
        await pg.click("#negGo")
        await pg.screenshot(path="s7_mgmt.png", full_page=True)
        # theme
        await pg.click("#settingsBtn"); await pg.select_option("#themeSelect","neon"); await pg.click("#settingsDialog .close-btn")
        # 40 semaines de simulation
        for _ in range(40):
            await pg.click("#advanceWeekBtn")
        await pg.click('[data-tab="dashboard"]')
        await pg.screenshot(path="s8_dash.png", full_page=True)
        print("news:", await pg.locator("#newsPanel .item-card").count(), "roster:", await pg.inner_text("#wrestlerCount"))
        print("errors:", errs)
        await b.close()
asyncio.run(main()); srv.terminate()
