import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { QueryCounter } from '@/components/features/learn/query-counter';
import { Quiz } from '@/components/features/learn/quiz';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'ORM Patterns & Pitfalls',
  description:
    'Everything the previous eleven lessons taught — laziness, N+1, races, transactions, pagination — as it actually appears in your Django/ORM code.',
};

export default function OrmPatternsPage() {
  return (
    <article>
      <LessonHeader
        section="Databases · 13"
        title="ORM Patterns & Pitfalls"
        intro="You now know what the database does: indexes, transactions, isolation, locks, keyset pagination. But you don't write SQL all day — you write Django ORM code, and the ORM cheerfully lets you generate catastrophic SQL without noticing. This lesson is the previous eleven lessons translated into the code you actually ship and review: where N+1 hides, where races hide, and which model field definitions fail code review."
      />

      <ConceptBlock title="The ORM is a SQL generator — and it's lazy">
        <p>
          A QuerySet is not data. It is a <strong>description of a query</strong> that has not run
          yet. <code>Order.objects.filter(status=&apos;pending&apos;)</code> sends nothing to the
          database — you can keep chaining <code>.filter()</code>, <code>.exclude()</code>,{' '}
          <code>.order_by()</code> for free. The SQL fires only when you <strong>evaluate</strong>{' '}
          the queryset: iterating it, calling <code>list()</code>, <code>len()</code>,{' '}
          <code>bool()</code>, slicing with a step, or serializing it in a template or DRF response.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`qs = Order.objects.filter(status="pending")   # no query yet
qs = qs.exclude(total=0).order_by("-created_at")  # still no query
print(qs.query)          # inspect the SQL it *would* run — still no query
first_page = qs[:20]     # LIMIT 20 added — STILL no query
for order in first_page: # NOW it executes, and the results are cached
    ...
for order in first_page: # second loop reuses the cache — no second query`}</pre>
        <p>
          Two consequences. First: build querysets freely — filters compose into one WHERE clause,
          not one query each. Second: an evaluated queryset <strong>caches its results</strong>, so
          iterating it twice is one query — but calling <code>len(qs)</code>, then{' '}
          <code>qs[0]</code>, then looping, on a <em>fresh</em> queryset each time is three separate
          round trips. Knowing exactly when evaluation happens is the skill everything else in this
          lesson builds on.
        </p>
      </ConceptBlock>

      <ConceptBlock title="N+1 — the bug you will actually ship">
        <p>
          The most common performance bug in any ORM codebase, and it never looks like a bug. You
          fetch a list of rows (1 query), then inside a loop you touch a related object — and each
          touch is a <strong>separate SELECT</strong>. One query becomes 1 + N. It works fine on
          your laptop with 5 rows, then production has 5,000. Run both versions and watch the SQL
          log:
        </p>
      </ConceptBlock>

      <QueryCounter
        title="The same page, two ways"
        variants={[
          {
            name: 'Naive loop',
            code: `orders = Order.objects.all()[:20]      # 1 query
for o in orders:
    print(o.id, o.customer.name)       # o.customer -> 1 query EACH`,
            queries: [
              'SELECT ... FROM orders LIMIT 20',
              'SELECT ... FROM customers WHERE id = 7',
              'SELECT ... FROM customers WHERE id = 12',
              'SELECT ... FROM customers WHERE id = 3',
              'SELECT ... FROM customers WHERE id = 7',
              'SELECT ... FROM customers WHERE id = 19',
              'SELECT ... FROM customers WHERE id = 4',
              'SELECT ... FROM customers WHERE id = 12',
              'SELECT ... FROM customers WHERE id = 8',
              'SELECT ... FROM customers WHERE id = 21',
              'SELECT ... FROM customers WHERE id = 3',
              'SELECT ... FROM customers WHERE id = 15',
              'SELECT ... FROM customers WHERE id = 7',
              'SELECT ... FROM customers WHERE id = 2',
              'SELECT ... FROM customers WHERE id = 19',
              'SELECT ... FROM customers WHERE id = 11',
              'SELECT ... FROM customers WHERE id = 4',
              'SELECT ... FROM customers WHERE id = 9',
              'SELECT ... FROM customers WHERE id = 12',
              'SELECT ... FROM customers WHERE id = 6',
              'SELECT ... FROM customers WHERE id = 14',
            ],
            note: '1 query for the orders + 1 per row = 1 + N. At 20 rows that is 21 queries; at 100 rows it is 101 — the page gets slower as the table grows. Notice customer 7 was fetched three separate times.',
            tone: 'bad',
          },
          {
            name: 'select_related',
            code: `orders = Order.objects.select_related("customer")[:20]
for o in orders:
    print(o.id, o.customer.name)       # already in memory — no query`,
            queries: [
              'SELECT ... FROM orders JOIN customers ON orders.customer_id = customers.id LIMIT 20',
            ],
            note: 'One JOIN, one query — at 20 rows, 100 rows, or 10,000 rows. The query count is constant regardless of page size, which is the property you should demand from every list endpoint.',
            tone: 'good',
          },
        ]}
      />

      <ConceptBlock title="The two fixes: select_related vs prefetch_related">
        <p>
          Which fix you use depends on the direction of the relationship.{' '}
          <code>select_related</code> works for <strong>ForeignKey and OneToOne</strong> (the
          &quot;many&quot; side pointing at the &quot;one&quot; side): the ORM adds a SQL{' '}
          <strong>JOIN</strong> and hydrates both objects from one result set — this can&apos;t work
          for many-valued relations, because a JOIN would duplicate the parent row.{' '}
          <code>prefetch_related</code> works for <strong>ManyToMany and reverse FK</strong>: the
          ORM runs a <strong>second query</strong> with <code>WHERE parent_id IN (...)</code> for
          all the parents at once, then stitches the objects together in Python. Two queries total —
          not 1 + N.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`Order.objects.select_related("customer", "customer__company")  # chained FKs: one bigger JOIN
Order.objects.prefetch_related("items")            # reverse FK: 2 queries
Order.objects.prefetch_related("items__product")   # nested: 3 queries — items, then their products

# Prefetch object: control the inner queryset (filter, order, even select_related inside it)
from django.db.models import Prefetch
Order.objects.prefetch_related(
    Prefetch("items", queryset=Item.objects.select_related("product").filter(active=True))
)`}</pre>
        <p>
          Using the wrong one is itself a review finding:{' '}
          <code>prefetch_related(&apos;customer&apos;)</code> on an FK wastes a round trip where a
          JOIN would do, and <code>select_related(&apos;items&apos;)</code> on a reverse FK simply
          raises an error.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Which optimization for which relationship"
        columns={['Relationship', 'Use', 'SQL emitted']}
        rows={[
          ['ForeignKey / OneToOne (forward)', 'select_related', 'One query with a JOIN'],
          [
            'Reverse ForeignKey (order.items)',
            'prefetch_related',
            'Two queries — second uses WHERE ... IN (parent ids)',
          ],
          [
            'ManyToManyField',
            'prefetch_related',
            'Two queries — second joins through the M2M table',
          ],
          [
            'Nested chain (items__product)',
            'prefetch_related with __ (or Prefetch)',
            'One extra query per level, still constant in N',
          ],
          [
            'Neither (the bug)',
            'attribute access in a loop',
            '1 + N queries — one SELECT per row touched',
          ],
        ]}
      />

      <ConceptBlock title="Where N+1 hides: serializers and properties">
        <p>
          The nasty versions don&apos;t have a visible loop. A DRF serializer <em>is</em> the loop —
          it runs once per object in the list. Any field that reaches through a relation fires a
          query per row:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`class OrderSerializer(serializers.ModelSerializer):
    customer_name = serializers.CharField(source="customer.name")  # N+1 if not select_related
    item_count = serializers.SerializerMethodField()

    def get_item_count(self, obj):
        return obj.items.count()          # 1 query PER ORDER — N+1

# Model properties hide it the same way:
class Post(models.Model):
    @property
    def comment_count(self):
        return self.comments.count()      # innocent-looking, fires per access`}</pre>
        <p>
          The serializer and the property are the wrong place to fix it — they can&apos;t see the
          whole list. <strong>Fix it at the view&apos;s queryset</strong>, the one place that knows
          all the rows being rendered:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`class OrderViewSet(viewsets.ModelViewSet):
    def get_queryset(self):
        return (
            Order.objects.filter(user=self.request.user)
            .select_related("customer")               # feeds source="customer.name"
            .annotate(item_count=Count("items"))      # replaces the method field
        )

# serializer: item_count = serializers.IntegerField(read_only=True)`}</pre>
        <p>
          Review checklist version: any loop touching <code>.related_object</code>? Any{' '}
          <code>source=&apos;fk.field&apos;</code>? Any <code>SerializerMethodField</code> or model{' '}
          <code>@property</code> calling <code>.count()</code>, <code>.filter()</code>,{' '}
          <code>.exists()</code>? Any <code>get_queryset()</code> with no{' '}
          <code>select_related</code>/<code>prefetch_related</code> feeding a nested serializer?
        </p>
      </ConceptBlock>

      <ConceptBlock title="Fetch less: columns, existence checks, and big exports">
        <p>
          N+1 is about query <em>count</em>; the next class of waste is query <em>width</em>. By
          default every queryset does <code>SELECT *</code>. When a list view needs three columns of
          a model with a huge <code>description</code> TEXT field, trim it:{' '}
          <code>only(&apos;id&apos;, &apos;name&apos;, &apos;price&apos;)</code> loads just those
          fields (touching an omitted field later triggers an extra query — a mini N+1 of its own),{' '}
          <code>defer(&apos;description&apos;)</code> excludes named fields, and{' '}
          <code>values(...)</code>/<code>values_list(...)</code> skip model instantiation entirely
          and return dicts/tuples — the cheapest option when you don&apos;t need model methods.
        </p>
        <p>
          Existence and counting have the same discipline. <code>len(User.objects.all())</code>{' '}
          loads <em>every row into Python memory</em> just to count them; <code>.count()</code> runs{' '}
          <code>SELECT COUNT(*)</code> in the database. And if you only need a yes/no,{' '}
          <code>.exists()</code> runs <code>SELECT 1 ... LIMIT 1</code> — cheaper than counting
          everything and comparing to zero. Finally, for large exports: a plain loop over a
          million-row queryset caches all million objects; <code>.iterator(chunk_size=2000)</code>{' '}
          streams them in chunks with no queryset cache, which is the difference between a working
          nightly export and an OOM kill.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Push computation into SQL: annotate and aggregate">
        <p>
          A Python loop that fetches rows and sums them in application code is doing the
          database&apos;s job over the network. You learned GROUP BY in SQL — <code>annotate</code>{' '}
          (per-row, GROUP BY) and <code>aggregate</code> (one result for the whole queryset) are the
          same thing:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`# BAD: N+1 AND Python-side math
totals = {}
for c in Category.objects.all():
    totals[c.name] = sum(p.price for p in c.products.all())

# GOOD: one query with GROUP BY, computed in the database
Category.objects.annotate(total=Sum("products__price"), n=Count("products"))

# One number for everything: aggregate
Order.objects.filter(status="paid").aggregate(revenue=Sum("total"))
# Conditional counting stays in SQL too:
Category.objects.annotate(pricey=Count("products", filter=Q(products__price__gt=100)))`}</pre>
      </ConceptBlock>

      <ConceptBlock title="Bulk operations — and what they silently skip">
        <p>
          Creating 1,000 rows with <code>.create()</code> in a loop is 1,000 INSERTs, each its own
          transaction and WAL flush (lesson 05&apos;s 100× slowdown, in ORM form). The bulk family
          collapses these into single statements:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`User.objects.bulk_create(objs, batch_size=500)              # multi-row INSERT
User.objects.bulk_create(objs, ignore_conflicts=True)        # ON CONFLICT DO NOTHING
User.objects.bulk_update(objs, fields=["status"], batch_size=500)
Order.objects.filter(status="pending").update(status="cancelled")  # one UPDATE, no fetch
Order.objects.filter(expired=True).delete()                  # one DELETE`}</pre>
        <p>
          The caveat that fails code reviews: <strong>all of these bypass the model layer</strong>.{' '}
          <code>bulk_create</code>, <code>bulk_update</code>, and queryset <code>.update()</code>/
          <code>.delete()</code> do not call your overridden <code>save()</code>, do not fire{' '}
          <code>pre_save</code>/<code>post_save</code> signals, and do not run model validation. If
          your cache invalidation, search indexing, or audit trail lives in a signal, bulk paths
          walk straight past it. And <code>ignore_conflicts=True</code> hides <em>every</em>{' '}
          constraint violation, not just the duplicate you had in mind — use it deliberately, not
          defensively.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Race conditions, in ORM shape">
        <p>
          Lesson 05&apos;s lost update, as it appears in a Django diff:{' '}
          <code>obj.balance -= amount; obj.save()</code>. Two requests both read 1000, both write
          their own answer, one deduction vanishes — no error raised. The fix is the same principle
          as before: never read-compute-write across statements when the database can do it
          atomically.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`# Atomic, single UPDATE under the row lock:
Wallet.objects.filter(id=wid).update(balance=F("balance") - amount)

# Need to VALIDATE before writing? Lock the row first:
with transaction.atomic():
    wallet = Wallet.objects.select_for_update().get(id=wid)  # SELECT ... FOR UPDATE
    if wallet.balance < amount:
        raise InsufficientFunds()
    wallet.balance -= amount
    wallet.save(update_fields=["balance"])`}</pre>
        <p>
          Note that <code>select_for_update()</code> outside <code>transaction.atomic()</code>{' '}
          raises an error — a lock released at statement end would protect nothing. The second
          classic race is <strong>check-then-create</strong>:{' '}
          <code>if not qs.exists(): create()</code> — two concurrent requests both see &quot;not
          exists&quot; and both create. <code>get_or_create()</code> is the right call,{' '}
          <strong>but only if a real unique constraint backs it in the database</strong>. Without
          the constraint, <code>get_or_create</code> is just check-then-create with nicer syntax —
          two requests can still race between its SELECT and INSERT and both succeed. With the
          constraint, the second INSERT fails at the database and Django retries the get. The
          constraint is the fix; <code>get_or_create</code> is the ergonomics.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Idempotency — surviving the double-click">
        <p>
          POST is not idempotent: a user double-clicks &quot;Pay&quot;, or a mobile client retries
          on a timeout that actually succeeded, and you charge twice. The pattern: the client
          generates an <strong>idempotency key</strong> (a UUID per logical operation) and sends it
          as a header; the server stores it on a column with a <strong>unique constraint</strong>{' '}
          and turns the create into a <code>get_or_create</code> on that key:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`class Order(models.Model):
    idempotency_key = models.CharField(max_length=64, unique=True)
    ...

def create_order(request):
    key = request.headers["Idempotency-Key"]
    order, created = Order.objects.get_or_create(
        idempotency_key=key,
        defaults={...},   # the actual order data
    )
    return Response(OrderSerializer(order).data,
                    status=201 if created else 200)`}</pre>
        <p>
          Same principle everywhere retries exist: a Celery payment task should{' '}
          <code>select_for_update()</code> the row and check{' '}
          <code>status == &apos;pending&apos;</code> before charging, so a retried task becomes a
          no-op instead of a second charge. The unique constraint (or the status check inside a
          lock) is what makes &quot;at least once&quot; delivery safe.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Field definitions that fail code review">
        <p>
          The most-flagged model lines involve two option pairs. First, <code>null=True</code> vs{' '}
          <code>blank=True</code>: <code>null</code> is a <strong>database</strong> fact (the column
          allows NULL); <code>blank</code> is a <strong>validation</strong> fact (forms and
          serializers accept empty). For optional <code>CharField</code>/<code>TextField</code>, use{' '}
          <code>blank=True</code> only — Django stores <code>&quot;&quot;</code>, and the column
          stays NOT NULL. Adding <code>null=True</code> to a string field creates{' '}
          <strong>two empty states</strong>: now <code>filter(subtitle=&quot;&quot;)</code> misses
          the NULLs and <code>filter(subtitle__isnull=True)</code> misses the empty strings.
          Non-string optional fields (<code>IntegerField</code>, <code>DateTimeField</code>,{' '}
          <code>ForeignKey</code>, <code>JSONField</code>) have no empty-string equivalent, so they
          genuinely need <code>null=True, blank=True</code> — and{' '}
          <code>completed_at = DateTimeField(blank=True)</code> without <code>null=True</code>{' '}
          passes validation, then crashes on save.
        </p>
        <p>
          Second, <code>on_delete</code>. <code>CASCADE</code> means &quot;deleting the parent
          silently deletes every child&quot; — fine for a Profile, catastrophic for{' '}
          <code>Order.user</code>, where deleting one user account erases their entire purchase
          history. For financial and audit data use <code>PROTECT</code> (deleting the parent raises
          an error while children exist). <code>SET_NULL</code> keeps the child and nulls the
          pointer — and{' '}
          <strong>
            requires <code>null=True</code>
          </strong>{' '}
          on the field, or the migration/delete blows up on a NOT NULL column. Choose per business
          rule, never by copy-paste.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Transactions and connections, Django edition">
        <p>
          Default Django runs in autocommit: <strong>each ORM call is its own transaction</strong>.
          Two consecutive <code>.save()</code> calls are two independent commits with a gap between
          them where a crash leaves you half-done. <code>transaction.atomic()</code> (decorator or
          context manager) makes a block all-or-nothing; nested <code>atomic()</code> blocks become
          SAVEPOINTs, exactly as in lesson 05. <code>ATOMIC_REQUESTS = True</code> wraps every view
          in one transaction — convenient consistency, but a slow view now holds its row locks and
          snapshot for the entire request, and external API calls inside the view happen inside a
          transaction, the anti-pattern you already know. Prefer explicit <code>atomic()</code>{' '}
          around just the writes, and <code>transaction.on_commit(...)</code> for side effects like
          Celery tasks and emails, so they fire only if the commit actually happens.
        </p>
        <p>
          On connections: by default Django opens and closes a database connection{' '}
          <em>per request</em>. <code>CONN_MAX_AGE = 60</code> keeps connections alive across
          requests, and at real scale you put PgBouncer in front — the pooling story from the
          connections lesson, unchanged. Just remember each Postgres connection is a process with
          real memory cost; &quot;more workers, more connections&quot; is how apps DDoS their own
          database.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Pagination in DRF — the keyset lesson, applied">
        <p>
          Every list endpoint needs pagination; an unpaginated <code>Product.objects.all()</code> is
          a memory bomb waiting for the table to grow. DRF ships two main strategies.{' '}
          <code>PageNumberPagination</code> (<code>?page=57</code>) is <code>LIMIT/OFFSET</code>{' '}
          underneath — simple, gives you page numbers and a total count, but page 2000 forces the
          database to scan and discard 100,000 rows first, and rows shift between pages as data is
          inserted. <code>CursorPagination</code> is <strong>keyset pagination</strong> from lesson
          08: it encodes the last-seen ordering value into an opaque cursor and the next page is{' '}
          <code>WHERE created_at &lt; cursor ORDER BY created_at DESC LIMIT 20</code> — constant
          time at any depth, no skipped or duplicated rows under concurrent writes. It requires a
          stable ordering (indexed, ideally unique) and gives up random page jumps and totals. Rule
          of thumb: admin tables with page numbers → PageNumber; infinite scroll, feeds, large or
          append-heavy tables → Cursor.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The same disease in every ORM">
        <p>
          Everything above was written in Django, but none of it is <em>about</em> Django. Every
          mainstream ORM — Django, SQLAlchemy, Prisma, ActiveRecord, Hibernate — makes the same core
          promise: <strong>relations look like attributes</strong>. And that promise has the same
          cost everywhere: the ORM can&apos;t know which relations you&apos;ll touch, so it defers
          loading them until you actually access one — and a loop over N parents that touches a
          relation per iteration fires a query per iteration. N+1 is not a Django bug or a
          SQLAlchemy bug; it is the <strong>structural consequence of lazy loading</strong>, and it
          follows you to every stack you&apos;ll ever work in. Only the spelling of the cure
          differs: <code>select_related</code> in Django, <code>joinedload</code> in SQLAlchemy,{' '}
          <code>include</code> in Prisma, <code>includes</code> in ActiveRecord. Learn the disease
          once, then just look up the local pharmacy.
        </p>
      </ConceptBlock>

      <ConceptBlock title="SQLAlchemy — the FastAPI stack's version">
        <p>
          SQLAlchemy relationships default to <code>lazy=&apos;select&apos;</code>: touching{' '}
          <code>order.customer</code> in a loop is one SELECT per touch — the identical 1 + N. The
          two eager-loading options map directly onto Django&apos;s pair: <code>selectinload</code>{' '}
          runs a second <code>WHERE id IN (...)</code> query (Django&apos;s{' '}
          <code>prefetch_related</code> — the right default for collections) and{' '}
          <code>joinedload</code> folds the relation into a JOIN (Django&apos;s{' '}
          <code>select_related</code> — for many-to-one/one-to-one):
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`from sqlalchemy import select
from sqlalchemy.orm import joinedload, selectinload

# FK / many-to-one -> JOIN, one query (like select_related)
stmt = select(Order).options(joinedload(Order.customer)).limit(20)

# collection / one-to-many -> second IN query (like prefetch_related)
stmt = select(Order).options(selectinload(Order.items).selectinload(Item.product))

result = await session.execute(stmt)
orders = result.scalars().all()`}</pre>
        <p>
          The async stack raises the stakes: under <code>AsyncSession</code>, lazy loading
          can&apos;t do implicit I/O from an attribute access, so touching an unloaded relation
          doesn&apos;t fire a slow query — it raises <code>MissingGreenlet</code>. In FastAPI async
          code, <strong>eager loading isn&apos;t an optimization, it&apos;s mandatory</strong> for
          every relation you touch. The second async trap is <code>expire_on_commit=True</code> (the
          default): after <code>commit()</code>, every object&apos;s attributes are expired, and the
          next access refetches from the database — which in async again raises instead of querying.
          Session factories in FastAPI apps almost always set <code>expire_on_commit=False</code>{' '}
          for this reason. For bulk work the shapes mirror Django&apos;s:{' '}
          <code>
            session.execute(update(Order).where(...).values(status=&apos;cancelled&apos;))
          </code>{' '}
          is one UPDATE with no fetch, and <code>bulk_insert_mappings</code> (or Core{' '}
          <code>insert()</code> with a list of dicts) is the multi-row INSERT — bypassing ORM
          events, exactly like Django&apos;s bulk family bypasses signals.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Prisma — the Node version">
        <p>
          Prisma&apos;s eager loading is <code>include</code> (fetch the relation too) and{' '}
          <code>select</code> (fetch only named fields — Django&apos;s <code>only()</code>):
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed">{`const orders = await prisma.order.findMany({
  take: 20,
  include: { customer: true, items: { include: { product: true } } },
});

// Prisma default strategy: one query per included relation level (like selectinload).
// Force a single JOIN instead when it wins:
const o = await prisma.order.findMany({
  relationLoadStrategy: 'join',      // preview feature: LEFT JOIN + JSON aggregation
  include: { customer: true },
});

await prisma.order.createMany({ data: rows, skipDuplicates: true });  // bulk INSERT

// Atomicity — array form or interactive transaction:
await prisma.$transaction(async (tx) => {
  const w = await tx.wallet.findUniqueOrThrow({ where: { id } });
  ...
});`}</pre>
        <p>
          Prisma has one genuinely distinctive weapon: a built-in <strong>dataloader</strong> that
          batches <code>findUnique</code> calls issued in the same event-loop tick into one{' '}
          <code>WHERE id IN (...)</code> query. That&apos;s why Prisma-backed GraphQL resolvers —
          where the framework fires all field resolvers concurrently — often dodge N+1 without
          trying. But it does <strong>not</strong> save a sequential loop:{' '}
          <code>for (const o of orders) await prisma.customer.findUnique(...)</code> awaits each
          call before issuing the next, so nothing shares a tick and you get N queries anyway — the
          fix is still <code>include</code> (or one <code>findMany</code> with{' '}
          <code>
            where: {'{'} id: {'{'} in: ids {'}'} {'}'}
          </code>
          ). Pagination tells the same story as DRF: <code>take</code>/<code>skip</code> is
          LIMIT/OFFSET with the same deep-page decay, and{' '}
          <code>
            cursor: {'{'} id: lastSeenId {'}'}
          </code>{' '}
          with <code>take</code> is keyset pagination — constant time at any depth.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="The same fix in each ORM's spelling"
        columns={['Task', 'Django ORM', 'SQLAlchemy / Prisma']}
        rows={[
          [
            'Eager-load a foreign key',
            'select_related("customer")',
            'joinedload(Order.customer) / include: { customer: true }',
          ],
          [
            'Eager-load a collection',
            'prefetch_related("items")',
            'selectinload(Order.items) / include: { items: true }',
          ],
          [
            'Bulk insert',
            'bulk_create(objs, batch_size=500)',
            'bulk_insert_mappings / createMany({ data })',
          ],
          [
            'Atomic increment',
            'update(balance=F("balance") - 50)',
            'update(...).values(balance=Wallet.balance - 50) / update({ data: { balance: { decrement: 50 } } })',
          ],
          [
            'Row lock',
            'select_for_update()',
            'select(...).with_for_update() / $queryRaw`... FOR UPDATE` in $transaction',
          ],
          [
            'Keyset pagination',
            'CursorPagination',
            'WHERE id < :last ORDER BY id DESC LIMIT n / cursor: { id }, take: n',
          ],
        ]}
      />

      <ConceptBlock title="Universal fast-query principles">
        <p>
          Strip away the spellings and six rules remain — they transfer to any ORM in any language,
          including the one you haven&apos;t met yet. <strong>1) Count your queries in dev</strong>:
          Django Debug Toolbar, SQLAlchemy&apos;s <code>echo=True</code>, Prisma&apos;s{' '}
          <code>log: [&apos;query&apos;]</code> — a list endpoint whose query count grows with row
          count is broken, full stop. <strong>2) Eager-load what you loop over</strong> — the fix
          always belongs where the list is fetched, never inside the loop or serializer.{' '}
          <strong>3) Push aggregation into the database</strong> — SUM/COUNT/GROUP BY belong in SQL,
          not in a loop over fetched rows. <strong>4) Bulk-write</strong> — one statement for a
          thousand rows, knowing what model-layer hooks you&apos;re skipping.{' '}
          <strong>5) Paginate by keyset</strong> for anything deep or append-heavy.{' '}
          <strong>6) Lock or use atomic expressions</strong> for read-modify-write — the database
          serializes concurrent writers; your application code cannot. Every performance review
          finding in every ORM codebase you&apos;ll ever touch is one of these six.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'QuerySets are lazy descriptions of SQL — nothing runs until iteration/list()/len()/bool(), and evaluated querysets cache their results.',
          'N+1: a list query plus a related-object touch per row. Fix at the view queryset — select_related (JOIN) for FK/OneToOne, prefetch_related (second IN query) for M2M/reverse FK, items__product or Prefetch() for nesting.',
          'N+1 hides in DRF serializers (source="fk.field", SerializerMethodField) and model @property — replace per-object queries with annotate() on the queryset.',
          'Bulk operations (bulk_create, bulk_update, .update(), .delete()) collapse N statements into one but skip save(), signals, and validation — know what your signals were doing before you bypass them.',
          'Races in ORM shape: read-modify-write → F() expressions or select_for_update inside transaction.atomic; check-then-create → get_or_create backed by a real unique constraint (without the constraint it is not safe); retried POSTs → idempotency key with unique=True.',
          'Field review traps: optional strings get blank=True only (null=True creates two empty states); optional non-strings need null=True too; on_delete by business rule — PROTECT for financial data, SET_NULL requires null=True, CASCADE only when children should die with the parent.',
        ]}
      />

      <PracticeLab
        title="ORM patterns"
        intro="All exercises use this schema: Customer(name); Order(customer=FK(Customer), status, total, created_at); Item(order=FK(Order, related_name='items'), product=FK(Product), quantity); Product(name, price); Wallet(user=OneToOne, balance); UserProfile(user=FK(User)). Reason on paper or in a Django shell with connection.queries."
        exercises={[
          {
            prompt:
              'This view renders 50 orders and the debug toolbar reports 151 queries. Explain the exact count, then fix it to a constant number of queries.',
            setup:
              'def order_report(request):\n    orders = Order.objects.all()[:50]\n    rows = []\n    for o in orders:\n        for item in o.items.all():\n            rows.append((o.id, o.customer.name, item.product.name))\n    return render(request, "report.html", {"rows": rows})',
            hint: '1 for orders + 50 for o.customer + 50 for o.items + ~50 for item.product. customer is a forward FK; items is a reverse FK; product is an FK on Item, reachable through the prefetch.',
            solution:
              'orders = (\n    Order.objects\n    .select_related("customer")            # JOIN — folds into query 1\n    .prefetch_related("items__product")    # +2 queries: items IN (...), products IN (...)\n)[:50]\n# Total: 3 queries at any page size.',
            explanation:
              'The 151 = 1 (orders) + 50 (customer per order) + 50 (items per order) + 50 (product per item, one item each here). select_related handles the forward FK with a JOIN; prefetch_related("items__product") batches the reverse FK and its nested FK into one IN-query per level. The count is now 3 whether the page shows 5 orders or 5,000.',
          },
          {
            prompt:
              'This DRF list endpoint is slow. Find both N+1 sources in the serializer and fix them without touching the serializer fields’ output shape.',
            setup:
              'class OrderSerializer(serializers.ModelSerializer):\n    customer_name = serializers.CharField(source="customer.name")\n    item_count = serializers.SerializerMethodField()\n\n    def get_item_count(self, obj):\n        return obj.items.count()\n\nclass OrderViewSet(viewsets.ModelViewSet):\n    queryset = Order.objects.all()\n    serializer_class = OrderSerializer',
            hint: 'The serializer runs once per order. One field reaches through an FK, the other runs a COUNT per object. Both fixes belong in the view’s queryset.',
            solution:
              'class OrderViewSet(viewsets.ModelViewSet):\n    serializer_class = OrderSerializer\n\n    def get_queryset(self):\n        return (\n            Order.objects\n            .select_related("customer")\n            .annotate(item_count=Count("items"))\n        )\n\n# serializer: replace the method field with\n#   item_count = serializers.IntegerField(read_only=True)',
            explanation:
              'source="customer.name" dereferences the FK per order (fixed by select_related); get_item_count runs SELECT COUNT(*) per order (fixed by annotate, which becomes one GROUP BY in the main query). The serializer cannot fix this itself — only the view sees the whole list.',
          },
          {
            prompt:
              'Rewrite this Python aggregation as a single ORM query: it computes revenue per customer for paid orders.',
            setup:
              'revenue = {}\nfor c in Customer.objects.all():\n    total = 0\n    for o in c.order_set.filter(status="paid"):\n        total += o.total\n    revenue[c.name] = total',
            hint: 'annotate with Sum, and push the status filter into the aggregate with filter=Q(...) so unpaid orders don’t pollute the sum.',
            solution:
              'from django.db.models import Sum, Q\n\ncustomers = Customer.objects.annotate(\n    revenue=Sum("order__total", filter=Q(order__status="paid"))\n)\n# {c.name: c.revenue for c in customers}  — one GROUP BY query',
            explanation:
              "The loop was 1 + N queries plus Python-side arithmetic shipping every order row over the network. annotate compiles to SELECT ... SUM(total) FILTER (WHERE status = 'paid') ... GROUP BY customer.id — the database does the math where the data lives.",
          },
          {
            prompt:
              'Under load, users occasionally end up with two UserProfile rows. Fix the race — and explain why swapping in get_or_create alone is NOT enough here.',
            setup:
              'class UserProfile(models.Model):\n    user = models.ForeignKey(User, on_delete=models.CASCADE)  # note: FK, not unique\n\ndef ensure_profile(user):\n    if not UserProfile.objects.filter(user=user).exists():\n        UserProfile.objects.create(user=user)',
            hint: 'Two requests can both pass the exists() check. get_or_create has the same window unless the database itself refuses the second INSERT. What constraint is missing on the model?',
            solution:
              '# 1. Add the real constraint (migration):\nclass UserProfile(models.Model):\n    user = models.OneToOneField(User, on_delete=models.CASCADE)\n    # or keep FK + Meta:\n    #   constraints = [UniqueConstraint(fields=["user"], name="uniq_profile_user")]\n\n# 2. Then the code is safe:\ndef ensure_profile(user):\n    profile, created = UserProfile.objects.get_or_create(user=user)\n\n# Migration: makemigrations creates AddConstraint / AlterField — dedupe existing rows first!',
            explanation:
              'get_or_create is SELECT-then-INSERT under the hood; without a unique constraint two concurrent calls can both SELECT nothing and both INSERT. With the constraint, the loser’s INSERT hits IntegrityError and Django re-runs the get, returning the winner’s row. The database constraint is the actual fix — get_or_create is just the recovery logic around it.',
          },
          {
            prompt:
              'This wallet deduction loses money under concurrent requests. Give two correct fixes: one when you don’t need to validate the balance, one when you do.',
            setup:
              'def deduct(wallet_id, amount):\n    w = Wallet.objects.get(id=wallet_id)\n    w.balance -= amount\n    w.save()',
            hint: 'Lost update from lesson 05. One fix is a single atomic UPDATE with F(); the other locks the row so the read and write happen under the same lock.',
            solution:
              '# No validation needed — one atomic statement:\nWallet.objects.filter(id=wallet_id).update(balance=F("balance") - amount)\n\n# Must check funds first — lock the row:\nwith transaction.atomic():\n    w = Wallet.objects.select_for_update().get(id=wallet_id)\n    if w.balance < amount:\n        raise InsufficientFunds()\n    w.balance -= amount\n    w.save(update_fields=["balance"])',
            explanation:
              'The original reads a value, computes in Python, and writes a literal — two requests interleave and one deduction disappears. F() compiles to SET balance = balance - X, atomic under the row lock. select_for_update makes the second request block until the first commits, so its read sees the updated balance. Note select_for_update outside atomic() raises an error.',
          },
          {
            prompt:
              'Sketch an idempotency-key mixin for DRF create endpoints: model field, the create logic, and the status codes for first vs repeated delivery.',
            hint: 'unique=True column + get_or_create keyed on the header value. First call → 201, replay → 200 with the original resource.',
            solution:
              'class IdempotencyKeyMixin:\n    def create(self, request, *args, **kwargs):\n        key = request.headers.get("Idempotency-Key")\n        if not key:\n            return Response({"detail": "Idempotency-Key required"}, status=400)\n        serializer = self.get_serializer(data=request.data)\n        serializer.is_valid(raise_exception=True)\n        obj, created = self.get_queryset().model.objects.get_or_create(\n            idempotency_key=key,\n            defaults={**serializer.validated_data, "user": request.user},\n        )\n        return Response(self.get_serializer(obj).data,\n                        status=201 if created else 200)\n\n# Model requirement:\n#   idempotency_key = models.CharField(max_length=64, unique=True)',
            explanation:
              'The unique constraint makes the replay collapse onto the original row instead of creating a duplicate; get_or_create turns the constraint violation into "return the existing object". The client retries fearlessly: same key, same result. Without unique=True this is theater — the race window is still open.',
          },
          {
            prompt:
              'Code-review these five field definitions. Each has a null/blank or on_delete bug — name the bug and the fix.',
            setup:
              'class Order(models.Model):\n    note        = models.CharField(max_length=200, null=True)                    # 1\n    reference   = models.CharField(max_length=64, null=True, blank=True)         # 2\n    shipped_at  = models.DateTimeField(blank=True)                               # 3\n    user        = models.ForeignKey(User, on_delete=models.CASCADE)              # 4\n    coupon      = models.ForeignKey(Coupon, on_delete=models.SET_NULL)           # 5',
            hint: 'Strings: blank only. Non-strings: need null too. on_delete: what should happen to orders when the user or coupon is deleted?',
            solution:
              '# 1 note: null=True on CharField, and forms still reject empty (no blank).\n#   FIX: models.CharField(max_length=200, blank=True)\n# 2 reference: two empty states (NULL and "") — filter(reference="") misses NULLs.\n#   FIX: blank=True only (unless "never provided" vs "empty" truly differ).\n# 3 shipped_at: blank=True passes validation but the column is NOT NULL — crashes on save.\n#   FIX: models.DateTimeField(null=True, blank=True)\n# 4 user: CASCADE — deleting a user silently erases their order history.\n#   FIX: on_delete=models.PROTECT (financial records must survive).\n# 5 coupon: SET_NULL without null=True — the delete fails on a NOT NULL column.\n#   FIX: models.ForeignKey(Coupon, null=True, blank=True, on_delete=models.SET_NULL)',
            explanation:
              'null is a database property, blank is a validation property. Optional strings store "" in a NOT NULL column (blank only); optional non-strings have no "" so they need null=True as well. on_delete encodes a business rule: PROTECT for data that must outlive its parent, SET_NULL only with a nullable column, CASCADE only when children are meaningless without the parent.',
          },
          {
            prompt:
              'Cross-stack: this async FastAPI route with SQLAlchemy raises MissingGreenlet in production (and would be an N+1 even if it didn’t). Explain both problems and fix the route.',
            setup:
              '@app.get("/orders")\nasync def list_orders(session: AsyncSession = Depends(get_session)):\n    result = await session.execute(select(Order).limit(20))\n    orders = result.scalars().all()\n    return [\n        {"id": o.id,\n         "customer": o.customer.name,          # boom\n         "items": [i.product.name for i in o.items]}\n        for o in orders\n    ]',
            hint: 'Relations default to lazy="select". Under AsyncSession an attribute access cannot await, so lazy loading raises instead of querying. joinedload for the many-to-one, selectinload chained for the collections.',
            solution:
              'from sqlalchemy.orm import joinedload, selectinload\n\n@app.get("/orders")\nasync def list_orders(session: AsyncSession = Depends(get_session)):\n    stmt = (\n        select(Order)\n        .options(\n            joinedload(Order.customer),                        # JOIN — like select_related\n            selectinload(Order.items).selectinload(Item.product),  # IN queries — like prefetch_related\n        )\n        .limit(20)\n    )\n    result = await session.execute(stmt)\n    orders = result.scalars().unique().all()\n    return [...]   # same body — every relation is now already loaded\n\n# Also: make the session factory use expire_on_commit=False, or any\n# attribute access after a commit refetches — and raises — the same way.',
            explanation:
              'In sync SQLAlchemy this route would "work" as a 1 + 20 + 20 N+1. Async removes the safety net: lazy loading needs implicit I/O during attribute access, which an async context cannot do, so it raises MissingGreenlet. The cure is the same as Django’s and it becomes mandatory: joinedload for many-to-one (one JOIN), selectinload for collections (one IN query per level) — 3 queries total at any page size. unique() is required after joinedload against collections to dedupe joined rows.',
          },
          {
            prompt:
              'Cross-stack: this Prisma handler runs one query per order. A teammate says "Prisma has a built-in dataloader, this is fine." Are they right? Fix the handler.',
            setup:
              'const orders = await prisma.order.findMany({ take: 50 });\nconst rows = [];\nfor (const o of orders) {\n  const customer = await prisma.customer.findUnique({\n    where: { id: o.customerId },\n  });\n  rows.push({ id: o.id, customer: customer.name });\n}',
            hint: 'The dataloader batches findUnique calls issued in the same event-loop tick. What does `await` inside a for-loop do to the ticks? The fix is include — or one findMany with an `in` filter.',
            solution:
              "// The teammate is wrong for THIS code: awaiting inside the loop serializes\n// the calls into different ticks, so nothing batches — 1 + 50 queries.\n\n// Fix — eager-load at the source:\nconst orders = await prisma.order.findMany({\n  take: 50,\n  include: { customer: true },        // 2 queries total (or 1 with relationLoadStrategy: 'join')\n});\nconst rows = orders.map((o) => ({ id: o.id, customer: o.customer.name }));\n\n// (A Promise.all over findUnique calls would batch into one IN query —\n// that's what saves GraphQL resolvers — but include is the honest fix here.)",
            explanation:
              'Prisma’s dataloader coalesces findUnique calls that occur in the same event-loop tick into one WHERE id IN (...) query — which is why GraphQL field resolvers, fired concurrently by the framework, often dodge N+1 for free. A sequential for/await loop defeats it completely: each await finishes before the next call is issued, one tick each, no batching. Same disease as Django’s loop over o.customer, same class of fix: load the relation where you fetch the list.',
          },
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A list page renders 40 orders. Django Debug Toolbar shows 41 queries: one on orders, then 40 identical SELECTs on customers differing only by id. What is happening and where is the correct fix?',
            options: [
              'The database is missing an index on customers.id — add one and the 40 queries become fast',
              'Classic N+1: the template touches order.customer per row; fix the view queryset with select_related("customer") so one JOIN replaces the 40 lookups',
              'The queryset cache is broken — call list() on the queryset before rendering',
            ],
            answer: 1,
            explanation:
              'The 1 + N signature is unmistakable: repeated single-row SELECTs varying only by id. customers.id is already indexed (primary key) — the queries are each fast, there are just 40 of them, and at 400 rows there would be 401. The fix belongs on the queryset that feeds the loop: select_related for a forward FK folds the customer into the first query’s JOIN.',
          },
          {
            question:
              'A signup handler runs: if not UserProfile.objects.filter(user=u).exists(): UserProfile.objects.create(user=u). Under load, some users have two profiles. The team replaces it with get_or_create but duplicates still appear. Why?',
            options: [
              'get_or_create must be wrapped in transaction.atomic() to work',
              'There is no unique constraint on the user column — get_or_create is still SELECT-then-INSERT, so two concurrent requests can both find nothing and both insert; add UniqueConstraint (or OneToOneField) and get_or_create becomes safe',
              'exists() uses a stale read replica; pointing it at the primary fixes it',
            ],
            answer: 1,
            explanation:
              'get_or_create without a backing unique constraint is just check-then-create with nicer syntax — the race window between its SELECT and INSERT remains. With the constraint, the second INSERT raises IntegrityError at the database and Django recovers by re-fetching the existing row. The constraint does the synchronizing; the ORM call is only the ergonomics around it.',
          },
          {
            question:
              'A wallet is debited with: w = Wallet.objects.get(id=1); w.balance -= 50; w.save(). After a traffic spike, the balance is higher than the sum of debits implies. No errors were logged. What happened?',
            options: [
              'A lost update: concurrent requests read the same balance and the last save() silently overwrote earlier deductions — fix with update(balance=F("balance") - 50) or select_for_update inside transaction.atomic',
              'A dirty read: one request saw uncommitted data — raise the isolation level',
              'save() failed silently — add update_fields=["balance"] so the write goes through',
            ],
            answer: 0,
            explanation:
              'Read-modify-write across statements is lesson 05’s lost update wearing ORM clothes: both requests read 1000, computed their own answer in Python, and the second write won. Postgres never allows dirty reads. F() compiles the arithmetic into the UPDATE itself, atomic under the row lock; select_for_update serializes the two requests when you need to validate first.',
          },
          {
            question:
              'An admin deletes an inactive user account. Minutes later, support reports that all of that user’s past orders — needed for accounting — are gone. No delete on orders appears in the application logs. What is the root cause?',
            options: [
              'A bug in the admin action deleted the orders in bulk',
              'Order.user was declared with on_delete=models.CASCADE, so the user delete cascaded through orders at the ORM/database level — financial FKs should use PROTECT (or SET_NULL with null=True)',
              'ATOMIC_REQUESTS rolled back the orders along with the user',
            ],
            answer: 1,
            explanation:
              'CASCADE means children die with the parent — silently, with no per-child log line, because it is one cascading delete, not N application-level deletes. For records that must outlive their parent (orders, invoices, payments) use PROTECT, which makes the user deletion fail loudly while orders exist, or SET_NULL (with null=True) if orphaned records are acceptable.',
          },
          {
            question:
              'A nightly export does: for row in Order.objects.all(): write_csv(row). It worked for months, then started getting OOM-killed at 4 million rows. The fix with the smallest diff?',
            options: [
              'Add select_related to make the query faster',
              'Wrap the loop in transaction.atomic() to reduce memory pressure',
              'Use Order.objects.all().iterator(chunk_size=2000) — it streams rows in chunks instead of caching the entire queryset in memory (and consider values() to skip model instantiation)',
            ],
            answer: 2,
            explanation:
              'A plain loop evaluates the queryset and caches every model instance — 4M objects in RAM. iterator() fetches in chunks and keeps no cache, so memory stays flat regardless of table size. select_related changes query shape, not result-set memory; transactions have nothing to do with Python memory.',
          },
          {
            question:
              'Code review: if Order.objects.filter(user=u).count() > 0: show_badge(). The table has 80 million rows. What do you flag?',
            options: [
              'Nothing — count() runs in the database, this is already optimal',
              'count() must scan/aggregate every matching row just to compare with zero; .exists() emits SELECT 1 ... LIMIT 1 and stops at the first match — the right tool for a boolean check',
              'It should be len(Order.objects.filter(user=u)) — len() is evaluated lazily',
            ],
            answer: 1,
            explanation:
              'count() is fine when you need the number; for a yes/no it does arbitrary extra work — COUNT(*) over all matches vs stopping at one row. exists() maps to an EXISTS/LIMIT 1 query that short-circuits. len(queryset) is the worst of the three: it loads every row into Python memory first.',
          },
          {
            question:
              'After switching an import from a .create() loop to bulk_create(objs, batch_size=500), the import is 40× faster — but the search index no longer picks up new products. Why?',
            options: [
              'batch_size=500 is too large and the index writer times out',
              'bulk_create skips model save() and pre_save/post_save signals — the post_save handler that queued index updates never fires; trigger indexing explicitly after the bulk insert (or via on_commit)',
              'bulk_create runs outside any transaction so the rows are invisible to the indexer',
            ],
            answer: 1,
            explanation:
              'The bulk family (bulk_create, bulk_update, queryset .update()/.delete()) writes SQL directly and bypasses the model layer: no overridden save(), no signals, no full_clean validation. Any side effect living in a signal — cache invalidation, search indexing, audit logs — silently stops on bulk paths. The speed comes precisely from skipping that machinery, so re-add what you still need explicitly.',
          },
          {
            question:
              'A feed endpoint uses PageNumberPagination. Users report the deep pages take seconds, and items sometimes repeat when scrolling while new posts arrive. Which change fixes both symptoms?',
            options: [
              'Raise PAGE_SIZE so there are fewer pages to fetch',
              'Add an index on the ordering column — OFFSET will then be free',
              "Switch to CursorPagination ordered by an indexed, stable column: keyset pagination seeks directly to WHERE created_at < cursor (constant time at any depth) and new inserts can't shift rows between pages",
            ],
            answer: 2,
            explanation:
              "PageNumber is LIMIT/OFFSET: page N forces the database to produce and discard all prior rows (an index doesn't remove the skip-and-discard), and inserts shift row positions so scrollers see duplicates. Cursor pagination is lesson 08's keyset technique: remember the last-seen value, seek past it with the index. The trade: no random page jumps, no total count — fine for a feed.",
          },
          {
            question:
              'You move from a Django project to a FastAPI service using async SQLAlchemy. A route that reads order.customer.name after fetching orders raises MissingGreenlet — the same code shape worked fine (if slowly) in Django. What changed?',
            options: [
              'AsyncSession requires all queries to be raw SQL — the ORM layer is sync-only',
              "Lazy loading needs to run implicit I/O during attribute access, which async code can't do — so instead of a hidden N+1, unloaded relations raise; eager loading (joinedload/selectinload) is mandatory for every relation you touch",
              'The session was closed too early — move the attribute access before session.commit()',
            ],
            answer: 1,
            explanation:
              'Django and sync SQLAlchemy quietly fire a query when you touch an unloaded relation — the N+1 works, it just gets slow. AsyncSession cannot await inside a plain attribute access, so the same touch raises MissingGreenlet instead. Perversely, this is a feature: the async stack turns every would-be N+1 into a loud error at development time, forcing you to declare loads up front with joinedload (many-to-one, JOIN) or selectinload (collections, IN query). The related trap: expire_on_commit=True makes attribute access after commit refetch — and raise — the same way.',
          },
          {
            question:
              'A Node teammate reviews a Django PR containing a per-row loop over order.customer and asks: "Doesn\'t the ORM batch these automatically? Prisma does." What is the accurate reply?',
            options: [
              'Correct — Django also batches identical queries in the same request, the loop is fine',
              "Prisma's dataloader only batches findUnique calls issued in the same event-loop tick (concurrent GraphQL resolvers) — it never saves a sequential await-in-loop, and Django has no such batching at all; in every ORM the real fix is eager-loading where the list is fetched: select_related here, include there",
              'Prisma batches because JavaScript is single-threaded; Python needs threads to do the same',
            ],
            answer: 1,
            explanation:
              'The dataloader is real but narrow: it coalesces same-tick findUnique calls into one IN query, which is exactly the shape concurrent GraphQL field resolvers produce. A sequential for/await loop — or any Django/SQLAlchemy loop — issues queries one at a time, and no batching applies. Relying on it is fragile even in Node; the portable fix is the one this lesson keeps repeating: declare the relations you need where you fetch the list (select_related/prefetch_related, joinedload/selectinload, include), so the query count stays constant in N.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
