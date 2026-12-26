// Phones only (theme/plan.css): the result in one compact bar that stays under the top bar while the inputs below it are edited.
// Put it first inside the card that holds the inputs: it sticks while that card is on screen.
import '../theme/plan.css';

export const StickySummary = ({ label, main, sub }: { label: string; main: string; sub: string }) => (
  <div className="pl-sticky">
    <span className="dash-k">{label}</span>
    <b>{main}</b>
    <span className="pl-sticky-sub">{sub}</span>
  </div>
);
