import asyncio, subprocess, time
from playwright.async_api import async_playwright
srv = subprocess.Popen(["python3","-m","http.server","8768","-d","/home/claude/pwsmobile"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={"width":390,"height":844})
        errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto("http://localhost:8768/index.html")
        await pg.wait_for_selector("#tutorialDialog[open]"); await pg.click("#tutoSkip")
        await pg.click("#loadStarterDbBtn")
        await pg.evaluate("generateRequest(); generateRequest(); save()")
        await pg.click('[data-tab="federation"]')
        print("requests:", await pg.locator(".rq-yes").count())
        await pg.locator(".rq-yes").first.click()
        print("promises:", await pg.evaluate("state.promises.map(p=>p.type+':'+promiseLabel(p))"))
        # random events don't crash
        await pg.evaluate("for(let i=0;i<RANDOM_EVENTS.length;i++){ RANDOM_EVENTS[i](); } save()")
        # promise kept: book beat/match_vs
        await pg.evaluate("""()=>{ const w=state.wrestlers.filter(x=>x.role!=='Road Agent'); state.promises.push({id:'t1',wrestlerId:w[0].id,type:'beat',targetId:w[1].id,status:'active',deadlineWeek:9,progress:0});
          const show=state.shows.find(s=>s.status!=='Terminé'); show.card=[{id:'s1',kind:'match',matchType:'1v1',duration:10,w1:w[0].id,w2:w[1].id,w3:'',w4:'',roadAgentId:'',winnerSide:'A',finish:'clean',titleId:'',rivalryId:''}]; selectedBookingShowId=show.id; save(); }""")
        await pg.click('[data-tab="booking"]'); await pg.click("#runShowBtn")
        await pg.wait_for_selector("#reportDialog[open]"); await pg.click("#rpClose")
        print("t1 status:", await pg.evaluate("state.promises.find(p=>p.id==='t1').status"))
        await pg.click('[data-tab="federation"]'); await pg.evaluate("window.scrollTo(0,0)")
        await pg.screenshot(path="i3_mgmt_top.png")
        print("errors:", errs); await b.close()
asyncio.run(main()); srv.terminate()
