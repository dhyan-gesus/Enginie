// How Enginie works, where its sounds and prices come from, and the credits for the recordings it uses.

import { watchReveals } from '../motion.js';

export function renderAbout(main) {
  main.innerHTML = `
    <div class="page-head">
      <h1>About Enginie</h1>
      <p>How Enginie works, where its example sounds and prices come from, and who made the recordings it uses.</p>
    </div>

    <section class="help-section" data-reveal aria-labelledby="how-title">
      <h2 id="how-title">How it works</h2>
      <ol class="step-list">
        <li><strong>It measures your recording.</strong> It checks whether there’s a clear steady pitch or a regular beat. Those simple measurements held up when we tested them on real recordings.</li>
        <li><strong>It uses your answers.</strong> Published research found that when and where a noise happens is about as useful as the sound itself.</li>
        <li><strong>It gives you a shortlist.</strong> Compare the top three by ear, then take what you’ve learned to a mechanic.</li>
      </ol>
    </section>


    <section class="help-section" data-reveal aria-labelledby="sounds-title">
      <h2 id="sounds-title">What the example sounds are</h2>
      <p class="section-lede">Every example sound you can play is computer-generated, because we only keep measurements of real recordings, not their audio. Engines are built from their real firing order, so a V8 and an inline 6 sound different for the right reasons. They’re there for you to listen to, and they play no part in choosing your results.</p>
    </section>

    <section class="help-section" data-reveal aria-labelledby="credits-title">
      <h2 id="credits-title">Recording credits</h2>
      <p class="section-lede">The real recordings come from <a href="https://freesound.org" rel="noopener">Freesound</a>. Most are in the public domain (CC0). These ones are used under Creative Commons Attribution licenses. Each was trimmed and reduced to measurements, and no audio from them is included in this site.</p>
      <ul class="dash-list">
        <li><a href="https://freesound.org/s/123684/" rel="noopener">Chev 350 failed start</a> and <a href="https://freesound.org/s/167911/" rel="noopener">Short Engine Turnover-No Start</a> by lonemonk, <a href="https://creativecommons.org/licenses/by/3.0/" rel="noopener">CC BY 3.0</a></li>
        <li><a href="https://freesound.org/s/191869/" rel="noopener">Palio</a> by rahulbasu, <a href="https://creativecommons.org/licenses/by/3.0/" rel="noopener">CC BY 3.0</a></li>
        <li><a href="https://freesound.org/s/259622/" rel="noopener">Diesel Engine Rattle</a> by Stevious42, <a href="https://creativecommons.org/licenses/by/3.0/" rel="noopener">CC BY 3.0</a></li>
        <li><a href="https://freesound.org/s/843896/" rel="noopener">Misfiring Engine Volvo 240</a> by j_soundeffects, <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener">CC BY 4.0</a></li>
        <li><a href="https://freesound.org/s/82321/" rel="noopener">squeaky brakes dry</a> by IEDLabs, <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener">CC BY 4.0</a></li>
        <li><a href="https://freesound.org/s/95376/" rel="noopener">Squeaky_Brakes</a> by tiredoldwhiteman, <a href="https://creativecommons.org/licenses/by/3.0/" rel="noopener">CC BY 3.0</a></li>
      </ul>
    </section>

    <section class="help-section" data-reveal aria-labelledby="costs-title">
      <h2 id="costs-title">Where the rest comes from</h2>
      <ul class="dash-list">
        <li><strong>Costs</strong> are rough estimates, worked out from a range of parts prices and typical shop hours. US prices use labor at $110 to $180 an hour. Prices for India use labor at ₹400 to ₹1,000 an hour, and parts at about ₹25 for every US dollar, because parts for common Indian cars cost far less than in the US. We checked several against published ranges, but those sources vary a lot, and your price will depend on your vehicle and where you live. Switch between them with the Prices button in the menu.</li>
        <li><strong>Fault advice</strong> is general mechanical knowledge. A professional mechanic hasn’t reviewed it yet, so treat it as a starting point.</li>
        <li><strong>Help with shops</strong> is general consumer guidance, not legal advice, and the rules differ from place to place.</li>
      </ul>
    </section>

    <section class="help-section" data-reveal aria-labelledby="privacy-title">
      <h2 id="privacy-title">Your privacy</h2>
      <p class="section-lede">Your recordings are analyzed on your own device, and nothing is uploaded. There are no accounts, ads or tracking. A recording you save stays in this browser until you delete it or clear your browser’s data. How-to videos load from YouTube only when you tap one.</p>
    </section>

    <section class="help-section" data-reveal aria-labelledby="sources-title">
      <h2 id="sources-title">Sources</h2>
      <ul class="dash-list">
        <li><a href="https://arxiv.org/abs/1911.02073" rel="noopener">OtoMechanic: Auditory Automobile Diagnostics via Query-by-Example</a></li>
        <li><a href="https://newsroom.aaa.com/wp-content/uploads/2016/12/Auto-Repair-Survey-FINAL.pdf" rel="noopener">AAA survey on trust in auto repair shops (2016)</a></li>
        <li><a href="https://financebuzz.com/car-maintenance-survey" rel="noopener">FinanceBuzz car maintenance survey (2025)</a></li>
        <li><a href="https://atg.wa.gov/all-consuming-blog/car-talk-interpreting-pings-and-squeaks" rel="noopener">Washington Attorney General: auto repair guidance</a></li>
        <li><a href="https://vehicleservicepros.com/service-repair/diagnostics-and-drivability/article/21093831/diagnosing-nvh" rel="noopener">Vehicle Service Pros: diagnosing noise and vibration</a></li>
        <li><a href="https://huggingface.co/datasets/RashmiKarunarathne/MyDataSet" rel="noopener">The phone recordings used for testing</a>. We used them to measure accuracy and to set the measurement thresholds and the overall balance of the example sounds. No audio from them is included in this site.</li>
      </ul>
    </section>
  `;
  return watchReveals(main);
}
