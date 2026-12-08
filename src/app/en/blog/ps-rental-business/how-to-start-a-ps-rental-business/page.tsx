import { BlogArticle, blogArticleMetadata } from "@/components/blog/BlogArticle";

// English edition of /blog/usaha-rental-ps/cara-memulai-usaha-rental-ps. Title, dek, dates, URL and
// hreflang pair: blog-data.ts ("startGuide").
export const metadata = blogArticleMetadata("startGuide", "en");

export default function Page() {
  return (
    <BlogArticle lang="en" articleKey="startGuide" relatedPillars={["app", "billing"]} relatedArticles={["startupCost", "billingSetup", "closeShift"]}>
      <p>
        Many people open a PS rental in reverse order: buy the consoles first, then think about location, pricing and how to record the money. The result is an outlet that is busy in its first week and slowly leaks money after that. This checklist comes from running a PS rental outlet ourselves, in the order we recommend you follow.
      </p>

      <h2>1. Research the Location and Market</h2>
      <ul>
        <li>Who are your customers: school kids, students, workers or families? That decides your busy hours and a fair price.</li>
        <li>Visit the nearest PS rentals at peak time. Note their hourly rate, consoles, condition, and whether they are often full.</li>
        <li>Look at access: near schools, campuses or busy roads is usually easier to fill.</li>
      </ul>

      <h2>2. Work Out Your Budget and Break-Even Point</h2>
      <p>
        List your upfront costs, monthly costs and reserve using the <a href="/en/blog/ps-rental-business/ps-rental-startup-costs">PS rental startup cost breakdown</a>, then find the minimum rental hours per month with the <a href="/en/blog/billing-and-operations/ps-rental-break-even-point">break-even formula</a>. If that target looks impossible for the location, change the plan now — not after you have bought the equipment.
      </p>

      <h2>3. Choose Consoles, TVs and the Number of Units</h2>
      <ul>
        <li>Start with as many units as you can supervise well. Three units that are always full beat eight units that are half empty.</li>
        <li>A mix of PS4s and a few PS5s is often a good compromise between budget and appeal.</li>
        <li>When choosing TVs, think early about how they will switch on and off with rental time. Android TVs and Samsung/LG TVs can be controlled automatically without extra hardware; standard TVs need a smart plug.</li>
      </ul>

      <h2>4. Layout and Electrics</h2>
      <ul>
        <li>Space the booths so sound doesn&apos;t carry and the cashier can see every unit.</li>
        <li>Check your power supply. Several consoles, TVs and cooling units run together for hours; avoid daisy-chained power strips.</li>
        <li>Plan airflow — hot consoles break down sooner.</li>
        <li>Make sure WiFi reaches every booth if you use smart TVs or smart plugs.</li>
      </ul>

      <h2>5. Set Rates and Packages</h2>
      <p>
        Hourly rates, bundles (for example 3 hours), member prices and night rates should be set before opening and displayed clearly. See <a href="/en/blog/billing-and-operations/how-to-price-ps-rentals">how to price PS rentals</a>.
      </p>

      <h2>6. Decide How to Record Rentals and Cash</h2>
      <p>This is the most underestimated part. There are three common options:</p>
      <ul>
        <li><strong>A notebook and stopwatch</strong> — cheap, but easy to miscount and hard to check later.</li>
        <li><strong>A separate timer per unit</strong> — tidier timing, but money, members and reports are still manual.</li>
        <li><strong>A PS rental billing system</strong> — duration and bills are calculated automatically, the TV switches off when time is up, and shift reports build themselves. See <a href="/en/blog/ps-rental-business/how-to-set-up-ps-rental-billing">how to set up PS rental billing</a>.</li>
      </ul>

      <h2>7. Cashier and Customer Rules</h2>
      <ul>
        <li>Who may start and end sessions, and how to handle extra time.</li>
        <li>Deposit or ID rules, if any.</li>
        <li>Rules for damaged controllers and equipment.</li>
        <li>How to close a shift: count physical cash and match it to the records — see <a href="/en/blog/billing-and-operations/how-to-close-a-ps-rental-cashier-shift">how to close a cashier shift</a>.</li>
      </ul>

      <h2>8. Test Run and Opening Day</h2>
      <ul>
        <li>The day before opening, switch every unit on at the same time and check power, internet, sound and controllers.</li>
        <li>Run a short test session on every unit to make sure timers and bills are right.</li>
        <li>On opening day, note the busiest hours and the most-requested units. That data guides promotions and new units.</li>
        <li>Give customers a way to reach you: a WhatsApp number, your Google Maps location and, if possible, online booking.</li>
      </ul>

      <h2>Checklist Summary</h2>
      <ul>
        <li>Location and market checked in person.</li>
        <li>Budget, monthly costs, reserve and break-even point calculated.</li>
        <li>Number of units, consoles and TV types chosen.</li>
        <li>Power, ventilation and WiFi ready.</li>
        <li>Rates and rules written down clearly.</li>
        <li>Rental and cash recording tested before opening.</li>
      </ul>
    </BlogArticle>
  );
}
