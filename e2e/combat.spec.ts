import { test, expect } from "@playwright/test";

test("combat survives the enemy's first attack and can restart", async ({page}) => {
  const pageErrors:string[]=[];
  page.on("pageerror",error=>pageErrors.push(error.message));
  await page.goto("/?actors=proxy");
  await expect(page.locator("#loading")).toBeHidden({timeout:15_000});
  await expect(page.locator("#stance-toggle")).toBeEnabled();

  // D8 regression: opening rapid slash used to throw inside the WebGL loop.
  await expect(page.locator("#phase")).toContainText("INCOMING", {timeout: 30000});
  await expect(page.locator("#phase")).toContainText("THE DUEL",{timeout:30_000});
  await expect(page.locator("#runtime-fault")).toBeHidden();
  expect(pageErrors).toEqual([]);

  // Reset must release pending projectiles, animations, wounds and buffered inputs.
  await page.locator("#restart").click();
  await expect(page.locator("#hero-hp")).toContainText("100 / 100");
  await expect(page.locator("#stance-toggle")).toBeEnabled();
  await expect(page.locator("#runtime-fault")).toBeHidden();
  expect(pageErrors).toEqual([]);
});

test("the build and touch/keyboard combat controls remain interactive",async ({page})=>{
  const pageErrors:string[]=[];
  page.on("pageerror",error=>pageErrors.push(error.message));
  await page.goto("/?actors=proxy");
  await expect(page.locator("#loading")).toBeHidden({timeout:15_000});
  await expect(page.locator("#build-summary")).toContainText(/BUILD/);
  await expect(page.locator("#attack")).toBeEnabled();
  await page.locator("#quality").click();
  await expect(page.locator("#quality")).toContainText(/HIGH|MOBILE/);
  await page.locator("#restart").click();
  await expect(page.locator("#phase")).toContainText("THE DUEL");
  if(test.info().project.name==="touch-chromium"){
    await expect(page.locator("#attack")).toBeVisible();
    await expect(page.locator("#dodge")).toBeVisible();
  }else{
    await page.keyboard.press("Digit2");
    await expect(page.locator("#weapon-deck .is-equipped")).toContainText("Sword");
  }
  await expect(page.locator("#runtime-fault")).toBeHidden();
  expect(pageErrors).toEqual([]);
});

test("D12 a sword strike needs no beat: a quick press still swings, with no timing bar",async ({page})=>{
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto("/?actors=proxy");
  await expect(page.locator("#loading")).toBeHidden({timeout:15000});
  await page.keyboard.press("Digit2");
  await expect(page.locator("#weapon-deck .is-equipped")).toContainText("Sword");
  await page.locator("#attack").click();
  // The beat is the release of the hold, never a prompt on screen.
  await expect(page.locator("#offense-rhythm")).toHaveCount(0);
  await expect(page.locator("#stance-toggle")).toBeEnabled({timeout:15000});
  await expect(page.locator("#runtime-fault")).toBeHidden();
  expect(errors).toEqual([]);
});

test("D13 sustains multiple enemy decisions without a soft-lock",async ({page})=>{
  // Rendering two whole undefended enemy turns with software WebGL can exceed
  // the default 45s test budget; a real stall still fails the strict deadline.
  test.setTimeout(95_000);
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto("/?actors=proxy");
  await expect(page.locator("#loading")).toBeHidden({timeout:15000});
  for(let turn=0;turn<2;turn++){
    await expect(page.locator("#stance-toggle")).toBeEnabled({timeout:20000});
    await expect(page.locator("#phase")).toContainText("INCOMING", {timeout: 30000});
    // An undefended fighter may legitimately lose after repeated enemy turns.
    // Victory/defeat are terminal game states, NOT runtime soft-locks.
    await expect(page.locator("#phase")).toContainText(/THE DUEL|DEFEAT/,
      {timeout:70000});
    await expect(page.locator("#runtime-fault")).toBeHidden();
    if((await page.locator("#phase").textContent())?.includes("DEFEAT")){
      await page.locator("#restart").click();
      await expect(page.locator("#stance-toggle")).toBeEnabled();
      await expect(page.locator("#hero-hp")).toContainText("100 / 100");
    }
  }
  expect(errors).toEqual([]);
});

test("D14 boss phase HUD starts in Sentinel and resets safely",async ({page})=>{
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto("/?actors=proxy");
  await expect(page.locator("#loading")).toBeHidden({timeout:15000});
  await expect(page.locator("#boss-phase-name")).toContainText("PHASE I · SENTINEL");
  await expect(page.locator("#boss-transition")).toBeHidden();
  await expect(page.locator(".game")).toHaveAttribute("data-boss-phase","1");
  await expect(page.locator("#phase")).toContainText("INCOMING", {timeout: 30000});
  await expect(page.locator("#phase")).toContainText("THE DUEL",{timeout:30000});
  await page.locator("#restart").click();
  await expect(page.locator("#boss-phase-name")).toContainText("PHASE I · SENTINEL");
  await expect(page.locator("#boss-transition")).toBeHidden();
  await expect(page.locator("#enemy-hp")).toContainText("88 / 88");
  await expect(page.locator("#runtime-fault")).toBeHidden();
  expect(errors).toEqual([]);
});

test("combat header links to Character Studio and back without advertising retired Lab",async({page})=>{
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto("/?actors=proxy");
  await expect(page.locator("#loading")).toBeHidden({timeout:20_000});
  const link=page.getByRole("link",{name:"Open Character Studio"});
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href","/studio/");
  await expect(page.locator("#character-lab-link")).toHaveCount(0);
  await link.click();
  await expect(page).toHaveURL(/\/studio\/$/);
  await expect(page.getByRole("heading",{name:"Character Studio"})).toBeVisible();
  await page.getByRole("link",{name:"Return to Trilok"}).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("#loading")).toBeHidden({timeout:20_000});
  await expect(page.locator("#boss-phase-name")).toContainText("SENTINEL");
  expect(errors).toEqual([]);
});

test("a player strike can overlap an incoming attack", async ({page}) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("/?actors=proxy");
  await expect(page.locator("#loading")).toBeHidden({timeout:15000});
  // Software WebGL can take longer to complete a pointer click than the
  // windup lasts. Activate the keyboard click path on the first incoming cue.
  const overlapped = await page.evaluate(() => new Promise<boolean>(resolve => {
    const phase = document.querySelector("#phase")!;
    const button = document.querySelector<HTMLButtonElement>("#attack")!;
    const attempt = () => {
      if (phase.textContent !== "INCOMING" || button.disabled) return;
      observer.disconnect();
      button.click();
      resolve(String(phase.textContent) === "BOTH STRIKING");
    };
    const observer = new MutationObserver(attempt);
    observer.observe(phase, {childList:true,subtree:true});
    attempt();
  }));
  expect(overlapped).toBe(true);
  await expect(page.locator("#phase")).toHaveText("THE DUEL");
  await expect(page.locator("#runtime-fault")).toBeHidden();
  expect(errors).toEqual([]);
});
