import type { TrackerState } from "../domain/creatine";
import { formatQuantity as number } from "../domain/format";
import { Icon } from "./Icon";
export function Guide({ tracker }: { tracker: TrackerState }) {
  return (
    <div className="guide-layout">
      <article className="paper guide-intro">
        <p className="eyebrow">The essentials</p>
        <h2>
          Small daily doses.
          <br />
          Gradual muscle stores.
        </h2>
        <p>
          Creatine helps recycle ATP, the energy used during short, intense
          efforts. Taking it consistently can raise the creatine stored in
          muscle over time.
        </p>
        <div className="guide-fact">
          <strong>3–5 g</strong>
          <span>
            Common daily adult routine
            <br />
            Creatine monohydrate
          </span>
        </div>
        <p>
          Loading is optional. A daily routine without loading takes about four
          weeks to raise stores to a similar level.
        </p>
        <a
          className="text-link"
          href="https://ods.od.nih.gov/factsheets/ExerciseAndAthleticPerformance-HealthProfessional/"
          target="_blank"
          rel="noreferrer"
        >
          Read the NIH evidence
          <Icon name="arrow" size={16} />
        </a>
      </article>
      <div className="guide-details">
        <details className="paper disclosure" open>
          <summary>How the estimate works</summary>
          <div>
            <p>
              Core estimates progress from your dated intake, using study
              protocols as anchors. It starts at a population reference of 120
              mmol/kg dry muscle and models an increase toward 160.
            </p>
            <p>
              The progress percentage describes only that modeled increase. Your
              actual stores, absorption, diet and response are unknown. This is
              an educational estimate, not a tissue measurement.
            </p>
            <p>
              Daily totals of 3–5 g add one routine step, calibrated to 28 days.
              Higher totals interpolate toward a six-day loading reference.
              These daily steps are model assumptions, not validated absorption
              kinetics.
            </p>
          </div>
        </details>
        <details className="paper disclosure">
          <summary>Loading is optional</summary>
          <div>
            <p>
              A common study protocol uses about 20 g/day for 5–7 days, divided
              into smaller doses, then 3–5 g/day. A weight-based reference is
              0.3 g/kg/day.
            </p>
            <p>
              At the current {number(tracker.profile.weightKg)} kg profile, that
              reference is {number(tracker.profile.weightKg * 0.3)} g/day. It is
              context, not an individualized instruction. Core caps modeled
              daily gains at the loading anchor.
            </p>
            <a
              href="https://www.ausport.gov.au/ais/nutrition/supplements/group_a/performance-supplements2/creatine/how-and-when-do-i-use-it"
              target="_blank"
              rel="noreferrer"
            >
              Australian Institute of Sport ↗
            </a>
          </div>
        </details>
        <details className="paper disclosure">
          <summary>What happens if I miss a day?</summary>
          <div>
            <p>
              Muscle stores usually return toward baseline over about 4–6 weeks
              after supplementation stops. One missed day does not empty them.
            </p>
            <p>
              Core uses a simple 35-day linear washout for completed days.
              Evidence does not establish the precise loss after one or two
              missed days. The model’s 2 g maintenance anchor comes from one
              small study; common public guidance uses 3–5 g/day.
            </p>
            <a
              href="https://doi.org/10.1186/s12970-017-0173-z"
              target="_blank"
              rel="noreferrer"
            >
              ISSN position stand ↗
            </a>
            <a
              href="https://doi.org/10.1152/jappl.1996.81.1.232"
              target="_blank"
              rel="noreferrer"
            >
              Hultman et al., 1996 ↗
            </a>
          </div>
        </details>
        {tracker.profile.skeletalMuscleMassKg !== undefined && (
          <details className="paper disclosure">
            <summary>Your muscle-scale reference</summary>
            <div>
              <p>
                With {number(tracker.profile.skeletalMuscleMassKg)} kg of
                skeletal muscle, a population assumption of 4.3 g of creatine
                per kg of wet muscle gives roughly{" "}
                {Math.round((tracker.profile.skeletalMuscleMassKg * 4.3) / 5) *
                  5}{" "}
                g as a scale illustration.
              </p>
              <p>
                That assumption varies by muscle, diet, age and activity. It
                cannot establish your retained creatine. This optional input
                does not change the buildup calculation.
              </p>
              <a
                href="https://pmc.ncbi.nlm.nih.gov/articles/PMC9745476/"
                target="_blank"
                rel="noreferrer"
              >
                Muscle-creatine concentration review ↗
              </a>
            </div>
          </details>
        )}
        {(tracker.profile.protein?.enabled ||
          Boolean(tracker.proteinDoses?.length)) && (
          <details className="paper disclosure">
            <summary>Protein in your routine</summary>
            <div>
              <p>
                Protein helps build and repair tissue. Common guidance for
                healthy athletes is about 1.2–2.0 g/kg/day from food and
                supplements together. Individual needs vary.
              </p>
              <p>
                At the current {number(tracker.profile.weightKg)} kg profile,
                that range is {number(tracker.profile.weightKg * 1.2)}–
                {number(tracker.profile.weightKg * 2)} g/day. Your Core goal is
                chosen manually; the initial 120 g is an example.
              </p>
              <p>
                Record known protein content from nutrition labels or measured
                portions. Protein entries do not change the creatine estimate.
              </p>
              <a
                href="https://ods.od.nih.gov/factsheets/ExerciseAndAthleticPerformance-HealthProfessional/#protein"
                target="_blank"
                rel="noreferrer"
              >
                NIH protein guidance ↗
              </a>
            </div>
          </details>
        )}
        <details className="paper disclosure">
          <summary>Who is this intended for?</summary>
          <div>
            <p>
              This tracker provides adult educational context. If you are under
              18, pregnant, managing a medical condition, or taking medication,
              discuss supplementation with a qualified clinician.
            </p>
            <p>
              Mention creatine supplementation when interpreting
              creatinine-based lab results. The app does not model kidney
              function, or make personal dosing or medical recommendations.
            </p>
          </div>
        </details>
      </div>
    </div>
  );
}
