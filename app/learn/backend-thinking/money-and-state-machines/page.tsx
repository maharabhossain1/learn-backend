import type { Metadata } from 'next';

import { CodeBlock } from '@/components/features/learn/code-block';
import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Quiz } from '@/components/features/learn/quiz';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Backend Thinking 03 — Money Flows & State Machines',
  description:
    'One asset, one claim. How a careful investment platform still paid the same money twice — five ways — and the modelling habits that prevent it.',
};

export default function MoneyAndStateMachinesPage() {
  return (
    <article>
      <LessonHeader
        section="Backend Thinking · 03"
        title="Money Flows & State Machines"
        intro="The audited platform had explicit transition tables, row locks on every state machine, and ledger rows unique per reference. It still had five separate ways to pay out money that was never owed. None of them were exotic: each was two individually-correct flows that didn't know about each other. This lesson is about thinking in claims on an asset, not in endpoints."
      />

      <ConceptBlock title="The domain in one paragraph">
        <p>
          An investor applies to a project, pays, and gets an <strong>Investment</strong> with a{' '}
          <code>principal_amount</code>. Each business year is settled; profit goes into an{' '}
          <strong>InvestmentProfitYearly</strong> row (or, for auto-compound investments, is folded
          into principal). Profit is paid out in staff-created <strong>batches</strong> (exported to
          a bank CSV). The investor can file a <strong>withdrawal</strong> (PRINCIPAL, PROFIT, or
          ALL), which staff approve and pay — sometimes in instalments. At maturity, the investor
          can instead <strong>reinvest</strong> principal + profit into a new investment.
        </p>
        <p>
          Count the flows that take value out of one investment: withdrawal, reinvestment, profit
          batch, instalment payments. Each was built and tested on its own. Now read the findings.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Five double-payouts, each from two flows that ignored each other"
        columns={['Flow A', 'Flow B', 'Observed loss (sandbox)']}
        rows={[
          [
            'Cash withdrawal of matured principal',
            'Reinvestment of the same principal',
            'Paid out 70,000 AND reinvested 75,000 from one position',
          ],
          [
            'Withdrawal being paid in instalments (PARTIALLY_PAID)',
            'A second full-principal withdrawal',
            '1,000,000 withdrawn against a 500,000 principal',
          ],
          [
            'Reinvestment submit #1',
            'Reinvestment submit #2 (concurrent)',
            'Two approved 63,000 reinvestments from one source',
          ],
          [
            'Investor PROFIT withdrawal',
            'Staff pay-remaining profit batch',
            '960,000 paid against 880,000 owed; year left OVERPAID',
          ],
          [
            'Auto-compounded profit already in principal',
            'Reinvestment adds "unpaid profit" again',
            '54,000 position became a 58,000 reinvestment',
          ],
        ]}
      />

      <ConceptBlock title="Habit 1: one asset, one claim — model the claim explicitly">
        <p>
          Every one of those bugs is the same sentence:{' '}
          <em>two processes both believed they were entitled to the same money</em>. Each flow
          validated its own preconditions (&quot;is there another withdrawal pending?&quot;) but
          nobody owned the question &quot;is this value already claimed by <strong>anything</strong>
          ?&quot;
        </p>
        <p>
          The robust shape is to make claims first-class. Either a single place that computes
          &quot;available&quot; by subtracting every open claim, or an actual reservation row that
          each flow must create under the asset&apos;s lock:
        </p>
        <CodeBlock
          code={`OPEN_WITHDRAWAL = ["PENDING", "APPROVED", "PARTIALLY_PAID"]
OPEN_REINVEST   = ~Q(status="REJECTED")

def available_principal(inv: Investment) -> Decimal:
    """The ONLY function any payout path may use. Call it under inv's row lock."""
    claimed = (
        inv.withdrawals.filter(status__in=OPEN_WITHDRAWAL, kind__in=["PRINCIPAL", "ALL"])
           .aggregate(s=Sum("amount"))["s"] or 0
    )
    if inv.reinvestments.filter(OPEN_REINVEST).exists():
        return Decimal("0")             # reinvestment claims the whole position
    return inv.principal_amount - claimed

def submit_withdrawal(user, inv_id, amount):
    with transaction.atomic():
        inv = Investment.objects.select_for_update().get(pk=inv_id, user=user)
        if amount > available_principal(inv):
            raise ValidationError("Amount exceeds what is available")
        return Withdrawal.objects.create(investment=inv, amount=amount, status="PENDING")

# reinvestment, batch creation, approval and mark-paid ALL call the same function`}
          language="python"
          className="mt-3"
        />
        <p>
          The key word is <strong>every</strong>. When you add a new outflow next year, it plugs
          into <code>available_*</code> — it cannot forget about the old ones, because the old ones
          are already in the subtraction.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Habit 2: define 'open' once">
        <p>
          The instalment bug was the most instructive. The guard &quot;one unresolved withdrawal per
          investment&quot; checked{' '}
          <code>status__in=[&quot;PENDING&quot;, &quot;APPROVED&quot;]</code>. Then someone added
          instalments and a new status, <code>PARTIALLY_PAID</code>. Nobody revisited the guard. A
          withdrawal halfway through being paid was, as far as the guard knew, finished.
        </p>
        <p>
          Status lists written inline at each call site rot every time the state machine grows. Put
          the classification next to the enum, and give it a test that fails when a new status is
          added without being classified:
        </p>
        <CodeBlock
          code={`class WithdrawalStatus(models.TextChoices):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    PARTIALLY_PAID = "PARTIALLY_PAID"
    PAID = "PAID"
    REJECTED = "REJECTED"

    @classmethod
    def open(cls):      return {cls.PENDING, cls.APPROVED, cls.PARTIALLY_PAID}
    @classmethod
    def terminal(cls):  return {cls.PAID, cls.REJECTED}

def test_every_status_is_classified():
    all_ = set(WithdrawalStatus)
    assert WithdrawalStatus.open() | WithdrawalStatus.terminal() == all_
    assert not (WithdrawalStatus.open() & WithdrawalStatus.terminal())`}
          language="python"
          className="mt-3"
        />
      </ConceptBlock>

      <ConceptBlock title="Habit 3: re-check at every step that moves money">
        <p>
          The profit double-pay happened because the withdrawable profit was{' '}
          <strong>priced once, at submit</strong>, and frozen. Between submit and mark-paid, a staff
          batch paid the same profit. Approval used the stored amount; mark-paid used the stored
          amount. Neither asked &quot;is this still owed?&quot;
        </p>
        <p>
          In multi-step workflows (submit → review → approve → pay) the world changes between steps.
          Any step that commits money must re-validate against current state, under lock. The audit
          also pointed out a nasty timing detail: the bank was paid from the batch&apos;s CSV export{' '}
          <em>before</em> staff clicked &quot;confirm&quot;, so a check that ran only at confirm
          came too late. <strong>Find the moment money actually leaves</strong> — that is where the
          last check belongs.
        </p>
        <CodeBlock
          code={`def _assert_still_withdrawable(w: Withdrawal, amount: Decimal) -> None:
    inv = Investment.objects.select_for_update().get(pk=w.investment_id)
    if inv.status not in {"ACTIVE", "MATURED", "PARTIAL_WITHDRAWN"}:
        raise ValidationError("Investment is no longer withdrawable")
    if amount > available_for(w, inv):          # excludes w's own claim
        raise ValidationError("Amount exceeds current entitlement")

# called in approve_request, create_payment_schedule, mark_paid, mark_instalment_paid`}
          language="python"
          className="mt-3"
        />
      </ConceptBlock>

      <ConceptBlock title="Habit 4: derived money has exactly one formula">
        <p>
          The model already had <code>InvestmentProfitYearly.remaining_amount</code>, which netted
          out carried debt, paid amount, <em>and</em> compounded amount. The reinvestment service
          wrote its own formula — <code>total_profit - carried_debt - paid_amount</code> — and
          forgot the compounded part. Since compounded profit was already inside{' '}
          <code>principal_amount</code>, it got counted twice.
        </p>
        <p>
          Whenever you see the same quantity computed in two places, assume they disagree. Put the
          formula on the model (a property, or a queryset annotation) and make every consumer use
          it. Code review heuristic: if a diff contains arithmetic on money fields, ask &quot;does a
          helper for this already exist?&quot;
        </p>
      </ConceptBlock>

      <ConceptBlock title="Habit 5: snapshot what was agreed; guard what is powerful">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Snapshot at agreement.</strong> The contract PDF was re-rendered from the
            investor&apos;s <em>current</em> profile at signing, so profile edits after staff review
            changed the executed agreement. Same for the payee: the bank CSV read the live bank
            account row, so an edit after approval redirected the payout. Copy the agreed values
            onto the contract / withdrawal row at the moment of agreement.
          </li>
          <li>
            <strong>Generic routes must not trigger privileged side effects.</strong> A{' '}
            <code>PATCH</code> that changes <code>actual_profit</code> should not quietly enqueue
            settlement. Side effects belong to explicit, explicitly-permissioned actions.
          </li>
          <li>
            <strong>Four eyes on staff money powers.</strong> Plain staff could set any
            investment&apos;s principal — including their own (1,000 → 9,999,999.99). It was a
            documented power, so not a &quot;vulnerability&quot;, but it&apos;s a single insider
            away from a loss. Require a second approver, and refuse edits to the actor&apos;s own
            records.
          </li>
          <li>
            <strong>Don&apos;t mark money paid before it&apos;s paid.</strong> Reinvestment submit
            marked unpaid profit as paid <em>before</em> approval; a later rejection never reversed
            it. State changes on money should happen at the step that makes them true.
          </li>
        </ul>
      </ConceptBlock>

      <PracticeLab
        title="Practice: break your own money flow on paper"
        exercises={[
          {
            prompt:
              'Take any system with balances (wallet, credits, inventory, seats). List every flow that DECREASES the asset. For each pair of flows, write one sentence: "if A and B both run on the same asset, what stops the total from exceeding the balance?"',
            hint: 'With n outflows there are n(n-1)/2 pairs, plus each flow paired with itself (concurrency). An empty answer is a bug.',
            solution:
              'Example — a wallet with: purchase, withdrawal-to-bank, transfer-to-friend, refund-reversal.\n\n| Pair | What stops overdraw? |\n|---|---|\n| purchase × purchase | conditional UPDATE balance >= price ✅ |\n| purchase × withdrawal | withdrawal checks balance at submit only ❌ (stale at payout) |\n| withdrawal × withdrawal | "one pending withdrawal" guard — but ignores PROCESSING status ❌ |\n| transfer × withdrawal | nothing — transfer debits immediately, withdrawal priced earlier ❌ |\n\nFix: a single available_balance() that subtracts every open hold, called under the wallet row lock by every flow, and re-called at payout.',
            explanation:
              'This pairwise table is the exercise the audit’s money hunter effectively ran. It is tedious, which is exactly why nobody does it — and why it finds real money.',
            language: 'markdown',
          },
          {
            prompt:
              'Write a regression test for the instalment bug: with withdrawal W1 in PARTIALLY_PAID, a new PRINCIPAL withdrawal for the same investment must be refused.',
            hint: 'Arrange state directly with the ORM; act through the API; assert both the status code and that no row was created.',
            solution:
              'def test_second_withdrawal_refused_while_first_partially_paid(api, investor, investment):\n    Withdrawal.objects.create(\n        investment=investment, kind="PRINCIPAL",\n        amount=investment.principal_amount, status="PARTIALLY_PAID",\n    )\n    api.force_authenticate(investor)\n    r = api.post("/api/withdrawals/", {\n        "investment": investment.id, "kind": "PRINCIPAL",\n        "amount": str(investment.principal_amount),\n    })\n    assert r.status_code == 400\n    assert investment.withdrawals.count() == 1',
            explanation:
              'Assert the invariant (still one withdrawal), not just the status code — a 400 that still inserted a row would pass a status-only test.',
            language: 'python',
          },
        ]}
      />

      <KeyTakeaways
        points={[
          'Most money bugs are two individually-correct flows claiming the same value. Think in claims on an asset, not in endpoints.',
          'Have one available_*() function that subtracts every open claim, called under the asset’s row lock by every outflow — including future ones.',
          'Define open/terminal status sets once, next to the enum, with a test that fails when a new status is unclassified.',
          'Re-validate at every step that moves money, and especially at the moment money actually leaves (which may be an export, not a "confirm" click).',
          'One formula per derived amount. A second implementation of the same arithmetic is a bug waiting to diverge.',
          'Snapshot agreed values (contract fields, payee) at agreement; keep privileged side effects off generic routes; put four eyes on staff money powers.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A team adds a new status ON_HOLD to refunds. Which design makes it impossible to forget it in the "one open refund per order" guard?',
            options: [
              'Add a comment above every guard reminding developers to update it',
              'An open() classmethod on the status enum used by every guard, plus a test asserting every status is classified open or terminal',
              'Only allow PENDING refunds to exist',
            ],
            answer: 1,
            explanation:
              'Classification next to the enum plus a completeness test turns "forgot to update the guard" into a failing CI run.',
          },
          {
            question:
              'A withdrawal amount is computed at submit time and stored. Staff approve three days later and mark it paid a week later. What is missing?',
            options: [
              'Nothing, the amount was validated at submit',
              'Re-validation of the entitlement under lock at approve and at mark-paid, since other flows may have consumed it meanwhile',
              'A cron job that recomputes all stored amounts nightly',
            ],
            answer: 1,
            explanation:
              'Stored amounts go stale. Each step that commits money re-checks current state; a nightly job still leaves windows.',
          },
          {
            question:
              'Reinvestment and withdrawal each check "is there another request of MY type pending?" Why is a matured investment still double-spendable?',
            options: [
              'Because the checks are not inside transactions',
              'Because neither flow checks the other flow’s claims — the asset has two claimants and no shared accounting',
              'Because Postgres READ COMMITTED allows dirty reads',
            ],
            answer: 1,
            explanation:
              'Each guard is correct within its own flow. The fix is mutual exclusion on the asset: both flows consult the same available() function under the same lock.',
          },
          {
            question:
              'Contract PDFs are generated when the investor signs, from the current user profile. Why might legal or finance object?',
            options: [
              'PDF generation is slow',
              'Profile edits made after staff reviewed the application change the executed agreement; agreed values should be snapshotted when the contract is issued',
              'PDFs cannot contain Unicode names',
            ],
            answer: 1,
            explanation:
              'What was reviewed must equal what was signed. Copy the fields onto the contract row at issue time and render from the copy.',
          },
          {
            question:
              'You find `total - debt - paid` computed in a reinvestment service, while the model has a remaining_amount property that also subtracts compounded profit. What should you do?',
            options: [
              'Leave both; they serve different screens',
              'Replace the inline formula with remaining_amount and add a test with a compounded year — two formulas for one quantity will diverge',
              'Delete remaining_amount since the service is the newer code',
            ],
            answer: 1,
            explanation:
              'That exact divergence over-credited reinvestments by the compounded profit. One formula, many consumers.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
