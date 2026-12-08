import { BlogArticle, blogArticleMetadata } from "@/components/blog/BlogArticle";

// English edition of /blog/usaha-rental-ps/modal-buka-usaha-rental-ps. Title, dek, dates, URL and
// hreflang pair: blog-data.ts ("startupCost").
export const metadata = blogArticleMetadata("startupCost", "en");

export default function Page() {
  return (
    <BlogArticle lang="en" articleKey="startupCost" relatedPillars={["billing", "app"]} relatedArticles={["startGuide", "breakEven", "pricing"]}>
      <p>
        The question future PS rental owners ask most is &ldquo;how much money do I need to open one?&rdquo;. The honest answer: there is no single number that fits everyone. Your budget depends on three things — <strong>how many units</strong> you open, <strong>which console generation</strong> (PS3, PS4 or PS5), and <strong>the venue</strong> (your own home or a rented shop). This article helps you build your own numbers instead of copying someone else&apos;s.
      </p>

      <h2>Two Kinds of Cost: Upfront and Monthly</h2>
      <p>Many PS rental plans fail not because the upfront budget was too small, but because monthly costs were never worked out. Keep them separate:</p>
      <ul>
        <li><strong>Upfront costs (one-off)</strong> — spent before opening day.</li>
        <li><strong>Monthly costs (recurring)</strong> — must be covered by revenue every month, busy or quiet.</li>
      </ul>

      <h2>Upfront Cost Items per Unit</h2>
      <p>One PS rental &ldquo;unit&rdquo; usually consists of:</p>
      <ul>
        <li><strong>The console</strong> — PS3, PS4 or PS5. This is the biggest item. Second-hand consoles are much cheaper, but check the fan, the HDMI port and the service history.</li>
        <li><strong>A TV or monitor</strong> — 32&ndash;43 inch screens are common. The TV type also decides how it can be switched off automatically later (see the billing section below).</li>
        <li><strong>Extra controllers</strong> — at least 2 per unit, plus spares, because controllers wear out fastest.</li>
        <li><strong>Games</strong> — digital (accounts) or discs. Focus on popular titles people in your area actually ask for.</li>
        <li><strong>Desk or booth, chairs, cables, power strips</strong> — including spare HDMI cables.</li>
      </ul>
      <p>Then there are <strong>one-off items for the whole outlet</strong>:</p>
      <ul>
        <li>Light renovation, lighting, fans or air conditioning, and signage.</li>
        <li>A WiFi router and internet connection (needed for billing, online booking and QR payments).</li>
        <li>An Android phone or computer for the cashier, and an optional thermal receipt printer.</li>
        <li>Opening stock of food and drinks if you sell F&amp;B.</li>
        <li>A rental deposit if you are not using your own home.</li>
      </ul>

      <h2>Monthly Costs</h2>
      <ul>
        <li>Rent (if you rent the space).</li>
        <li>Electricity — consoles, TVs and cooling run for hours every day.</li>
        <li>Internet.</li>
        <li>Staff wages if you don&apos;t run the counter yourself.</li>
        <li>Maintenance: replacement controllers, thermal paste, dust cleaning, repairs.</li>
        <li>Game subscriptions or a cashier/billing system.</li>
      </ul>

      <h2>How to Work It Out for 4 Units</h2>
      <p>
        <em>This is only an illustration of the method — console, TV and rent prices differ from city to city and change over time. Replace them with prices you check yourself in shops or online marketplaces.</em>
      </p>
      <p>Build a simple table like this:</p>
      <ul>
        <li>Cost per unit = console + TV + extra controllers + games + desk/cables.</li>
        <li>Total unit cost = cost per unit × 4.</li>
        <li>Outlet cost = renovation + router + cashier device + F&amp;B stock + rental deposit.</li>
        <li><strong>Total upfront budget = total unit cost + outlet cost + a reserve of 2&ndash;3 months of monthly costs.</strong></li>
      </ul>
      <p>
        The reserve is often forgotten, yet the first months are usually not busy yet. Without it, one slow month can force you to sell a unit.
      </p>

      <h2>PS3, PS4 or PS5: Which Makes More Sense?</h2>
      <ul>
        <li><strong>PS3</strong> — the smallest budget, suited to low-price markets and younger customers. New games are limited and older units need servicing more often.</li>
        <li><strong>PS4</strong> — the most balanced choice for most rentals: its games are still in demand and second-hand units are affordable.</li>
        <li><strong>PS5</strong> — the biggest budget, but it can command a higher hourly rate and attract customers looking for the newest games. Many outlets start with a mix: several PS4s plus one or two PS5s.</li>
      </ul>
      <p>
        The price gap between generations needs care so both keep getting rented — see <a href="/en/blog/billing-and-operations/ps4-vs-ps5-rental-pricing">PS4 vs PS5 rental pricing</a>.
      </p>

      <h2>How Long Until You Break Even?</h2>
      <p>
        Once you know your total budget and monthly costs, work out how many rental hours per month you need to break even. The formula and a worked example are in <a href="/en/blog/billing-and-operations/ps-rental-break-even-point">PS rental break-even point</a>. Then ask: is that number of hours realistic for your location?
      </p>

      <h2>Keeping Costs Down Without Hurting Customers</h2>
      <ul>
        <li><strong>Start with fewer units</strong> and add more once usage data shows they are often full.</li>
        <li><strong>Use an Android phone as the cashier</strong> — a computer is not required.</li>
        <li><strong>Choose TVs that are easy to control automatically.</strong> Android TVs and Samsung/LG TVs can be switched off automatically without extra hardware; standard TVs need a smart plug.</li>
        <li><strong>Don&apos;t leak money from day one.</strong> Cash lost to manual time counting is often larger than any discount you negotiate on equipment. Read <a href="/en/blog/billing-and-operations/ps-rental-cashier-mistakes">5 PS rental cashier mistakes</a>.</li>
      </ul>

      <h2>Checklist Before You Buy</h2>
      <ul>
        <li>You know your target customers and the average rental price nearby.</li>
        <li>You have a table of upfront costs, monthly costs and a reserve.</li>
        <li>You have calculated your break-even point and minimum monthly rental hours.</li>
        <li>You have decided how to record rentals and cash — by hand or with a <a href="/en/playstation-rental-billing-software">PS rental billing system</a>.</li>
      </ul>
      <p>
        Next step once your budget is ready: follow the <a href="/en/blog/ps-rental-business/how-to-start-a-ps-rental-business">checklist for starting a PS rental business</a>, from preparation to opening day.
      </p>
    </BlogArticle>
  );
}
