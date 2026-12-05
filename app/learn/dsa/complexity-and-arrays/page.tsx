import { AlertTriangle, Lightbulb, Target } from 'lucide-react';
import type { Metadata } from 'next';

import { Callout } from '@/components/features/learn/callout';
import { CodeBlock } from '@/components/features/learn/code-block';
import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { Quiz } from '@/components/features/learn/quiz';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Complexity & Array Patterns',
  description:
    'Big-O as a decision tool, the array and string traps, and the three patterns — two pointers, sliding window, prefix sums — that turn O(n²) loops into O(n).',
};

export default function ComplexityAndArraysPage() {
  return (
    <article>
      <LessonHeader
        section="DSA · 01"
        title="Complexity & Array Patterns"
        intro="Every data structure is a trade: make one operation fast by making another slow. Big-O is the language for that trade, and arrays are where it first bites. This lesson gives you the vocabulary, then the three array patterns that cover a third of all interview questions."
      />

      <ConceptBlock title="Big-O: what problem it solves">
        <p>
          <strong>The problem.</strong> &quot;My solution runs in 2 seconds&quot; means nothing — on
          what machine, with what input size, in what language? You need a way to compare two
          algorithms that survives hardware, language and constant factors.
        </p>
        <p>
          <strong>The answer.</strong> Big-O describes how the work <em>grows</em> as the input
          grows. Not how long it takes — how it scales. Two rules get you 95% of the way: drop
          constants (<code>O(2n)</code> → <code>O(n)</code>) and keep only the dominant term (
          <code>O(n² + n)</code> → <code>O(n²)</code>). Both are justified by the same fact: at
          large n, everything else is noise.
        </p>
        <p>
          <strong>How you actually use it in an interview.</strong> Backwards. The constraint tells
          you the complexity, and the complexity tells you the technique. See <code>n ≤ 10⁵</code>{' '}
          and you know an O(n²) double loop is dead — you need O(n log n) or O(n), which means
          sorting, a hash map, or two pointers. You have narrowed the solution space before writing
          a line.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="How each complexity class behaves as input grows"
        columns={['Complexity', 'Steps at n = 1,000,000', 'What produces it']}
        rows={[
          ['O(1)', '1', 'Hash lookup, array index, stack push/pop, math'],
          ['O(log n)', '20', 'Binary search, balanced tree ops, heap push/pop'],
          ['O(n)', '1 million', 'One pass: scan, two pointers, sliding window, BFS/DFS'],
          ['O(n log n)', '20 million', 'Sorting, heap-building n items, divide and conquer'],
          ['O(n²)', '10¹² — too slow', 'Nested loops over the same input, naive pair checks'],
          ['O(2ⁿ) / O(n!)', 'Hopeless past n≈20', 'Subsets, permutations, unmemoized recursion'],
        ]}
      />

      <ConceptBlock title="Reading the constraint like a menu">
        <p>
          Interviewers pick <code>n</code> deliberately. Memorize this mapping — it is the single
          highest-leverage thing on this page:
        </p>
        <CodeBlock
          showLineNumbers={false}
          code={`n <= 20            -> O(2^n) or O(n!)   backtracking, subsets, permutations
n <= 500           -> O(n^3)            3 nested loops, Floyd-Warshall, interval DP
n <= 5,000         -> O(n^2)            DP on pairs, edit distance, naive is fine
n <= 10^6          -> O(n log n)        sort it, or heap / binary search on answer
n <= 10^8          -> O(n)              single pass only: hash, two pointers, window
n  > 10^8          -> O(log n) / O(1)   math, bit tricks, precomputed prefix sums`}
        />
        <p>
          <strong>Space complexity</strong> follows the same rules and gets asked as a follow-up
          (&quot;can you do it in O(1) extra space?&quot;). Recursion is the one people forget: the
          call stack is real memory, so a recursion of depth n costs O(n) space even if the function
          allocates nothing.
        </p>
        <Callout variant="watch-out" icon={AlertTriangle} title="Amortized is not average">
          <p>
            Appending to a Python list is <code>O(1) amortized</code>: most appends are instant, but
            when the backing array fills, it allocates a bigger one and copies everything — that one
            append is O(n). Spread across n appends the copying totals O(n), so <em>per append</em>{' '}
            it averages to O(1). Say &quot;amortized&quot; out loud when you claim it; it shows you
            know the resize is happening.
          </p>
        </Callout>
      </ConceptBlock>

      <ConceptBlock title="The array: one contiguous block">
        <p>
          <strong>What it is.</strong> A fixed-size run of equally-sized slots laid end to end in
          memory. That layout is the whole story: the address of element <code>i</code> is{' '}
          <code>base + i × item_size</code>, a single multiply-and-add.
        </p>
        <p>
          <strong>Problem it solves.</strong> Instant access to the i-th thing, and cache-friendly
          iteration — neighbouring elements sit on the same CPU cache line, which is why a linear
          scan of an array beats a linked list of the same length in practice even though both are
          O(n).
        </p>
        <p>
          <strong>What it costs.</strong> Inserting or deleting anywhere but the end shifts
          everything after it: O(n). Searching an unsorted array is O(n) because the layout tells
          you nothing about where a <em>value</em> lives, only where an <em>index</em> lives.
        </p>
        <p>
          <strong>When to use it.</strong> Default to it. Reach for something else only when you
          have a specific need it can&apos;t serve: lookup by value (hash map), ordered lookup
          (tree), repeated min/max (heap), insertion in the middle (linked list).
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Array operation costs"
        columns={['Operation', 'Cost', 'Why']}
        rows={[
          ['Read / write by index', 'O(1)', 'Address arithmetic — no search'],
          ['Append at end', 'O(1) amortized', 'Write into spare capacity; resize occasionally'],
          ['Insert / delete at front or middle', 'O(n)', 'Every later element shifts one slot'],
          ['Search (unsorted)', 'O(n)', 'No structure to exploit — check every slot'],
          ['Search (sorted)', 'O(log n)', 'Binary search halves the range each step'],
        ]}
      />

      <ConceptBlock title="Strings: arrays with an immutability trap">
        <p>
          In Python, Java and JavaScript a string is <strong>immutable</strong> — every
          &quot;modification&quot; builds a new string and copies the old contents. So building a
          result character by character with <code>s += c</code> inside a loop is quietly O(n²): n
          appends, each copying up to n characters.
        </p>
        <CodeBlock
          language="python"
          code={`# O(n^2) - a new string object every iteration
out = ""
for c in text:
    out += c

# O(n) - collect into a list, join once
parts = []
for c in text:
    parts.append(c)
out = "".join(parts)`}
        />
        <p>
          The other string facts worth having ready: <code>s[i:j]</code> is a <em>copy</em>, so
          slicing inside a loop can hide an O(n²); comparing two strings is O(length), not O(1); and
          anagram/frequency questions are almost always a 26-slot count array or a{' '}
          <code>Counter</code>, never sorting.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Pattern 1 — Two pointers">
        <p>
          <strong>Problem it solves.</strong> &quot;Find a pair / triplet / subarray satisfying
          X&quot; naively means checking every pair: O(n²). Two pointers gets it to O(n) by
          exploiting order — each step moves a pointer forward and <em>never</em> moves it back, so
          the total work is bounded by the length of the array.
        </p>
        <p>
          <strong>How it works.</strong> Two indices walk the array under a rule that guarantees no
          valid answer is skipped. The two shapes:
        </p>
        <CodeBlock
          language="python"
          code={`# Converging: left and right close in. Needs a SORTED array.
def two_sum_sorted(nums, target):
    lo, hi = 0, len(nums) - 1
    while lo < hi:
        s = nums[lo] + nums[hi]
        if s == target:
            return [lo, hi]
        if s < target:
            lo += 1        # only a bigger left value can help
        else:
            hi -= 1        # only a smaller right value can help
    return []

# Fast/slow: one pointer writes, one reads. In-place, O(1) space.
def remove_duplicates(nums):
    write = 1
    for read in range(1, len(nums)):
        if nums[read] != nums[write - 1]:
            nums[write] = nums[read]
            write += 1
    return write           # length of the deduped prefix`}
        />
        <p>
          <strong>When to use it.</strong> The input is sorted (or you can afford to sort it); the
          answer is a pair or a contiguous range; you are asked to modify the array in place with
          O(1) extra space; or you are working from both ends (palindromes,
          container-with-most-water, reversing).
        </p>
        <p>
          <strong>When not to.</strong> Unsorted input where sorting destroys required index order —
          use a hash map instead (classic Two Sum returns original indices, so hash map wins).
        </p>
      </ConceptBlock>

      <ConceptBlock title="Pattern 2 — Sliding window">
        <p>
          <strong>Problem it solves.</strong> &quot;Best contiguous subarray/substring&quot;
          questions. Recomputing each window from scratch is O(n·k); a window instead{' '}
          <em>slides</em> — add the entering element, remove the leaving one — so each element is
          added once and removed once: O(n).
        </p>
        <p>
          <strong>Fixed window</strong> when the size k is given; <strong>variable window</strong>{' '}
          when the size is whatever satisfies a constraint. The variable form is the one that shows
          up most:
        </p>
        <CodeBlock
          language="python"
          code={`# Longest substring with no repeated character
def longest_unique(s):
    seen = {}          # char -> last index
    best = left = 0
    for right, c in enumerate(s):
        # shrink from the left only as far as the duplicate forces
        if c in seen and seen[c] >= left:
            left = seen[c] + 1
        seen[c] = right
        best = max(best, right - left + 1)
    return best

# Fixed window of size k: max sum
def max_sum_k(nums, k):
    total = sum(nums[:k])
    best = total
    for i in range(k, len(nums)):
        total += nums[i] - nums[i - k]   # enter, leave
        best = max(best, total)
    return best`}
        />
        <p>
          <strong>When to use it.</strong> The words <em>contiguous</em>, <em>substring</em>,{' '}
          <em>subarray</em>, <em>window</em>, <em>at most K distinct</em>,{' '}
          <em>longest/shortest such that…</em> — and the elements are non-negative, or the
          constraint is monotone (growing the window can only make it &quot;worse&quot;, so
          shrinking is always the right repair).
        </p>
        <Callout variant="pitfall" icon={AlertTriangle} title="Negative numbers break the window">
          <p>
            &quot;Longest subarray summing to K&quot; with negative numbers is <em>not</em> a
            sliding window — growing the window can decrease the sum, so the shrink rule is no
            longer valid. That one is a prefix-sum + hash map problem. The window needs
            monotonicity; when the array can go down as well as up, it is gone.
          </p>
        </Callout>
      </ConceptBlock>

      <ConceptBlock title="Pattern 3 — Prefix sums">
        <p>
          <strong>Problem it solves.</strong> Many range queries on a static array. Summing{' '}
          <code>nums[i..j]</code> per query is O(n) each; over q queries that&apos;s O(n·q). Pay
          O(n) once up front and every query becomes O(1).
        </p>
        <CodeBlock
          language="python"
          code={`# prefix[i] = sum of the first i elements
prefix = [0]
for x in nums:
    prefix.append(prefix[-1] + x)

range_sum = prefix[j + 1] - prefix[i]     # sum of nums[i..j], O(1)

# The real power: subarrays summing to k, in O(n), negatives allowed
def count_subarrays_sum_k(nums, k):
    counts = {0: 1}        # prefix value -> how many times seen
    running = answer = 0
    for x in nums:
        running += x
        answer += counts.get(running - k, 0)   # a seen prefix completes a window
        counts[running] = counts.get(running, 0) + 1
    return answer`}
        />
        <p>
          <strong>When to use it.</strong> Repeated range sums over data that doesn&apos;t change;
          &quot;count subarrays with property P&quot; where P is expressible as a difference of
          prefixes (sum = k, even count, balanced 0s and 1s). The same trick generalizes: prefix
          XOR, prefix max, prefix counts, and 2-D prefix sums for submatrix queries.
        </p>
        <p>
          <strong>When not to.</strong> The array is being updated between queries — rebuilding the
          prefix is O(n) per update. That is what a Fenwick/segment tree is for (O(log n) update{' '}
          <em>and</em> query).
        </p>
      </ConceptBlock>

      <ConceptBlock title="Signal → pattern">
        <p>
          In an interview you get about thirty seconds to pick a direction. Read the signal, name
          the pattern out loud, then code:
        </p>
        <CodeBlock
          showLineNumbers={false}
          code={`"sorted array" + pair/triplet          -> two pointers
"contiguous" / "substring" / "window"  -> sliding window
"range sum" / "count subarrays = k"    -> prefix sums (+ hash map)
"in place, O(1) space"                 -> fast/slow pointers
"find/seen before?"                    -> hash map or set
"kth largest / top k"                  -> heap
"next greater element"                 -> monotonic stack
"all combinations / permutations"      -> backtracking
"shortest path, unweighted"            -> BFS
"count ways / min cost to reach"       -> dynamic programming`}
        />
        <Callout variant="pattern" icon={Target} title="Say the complexity before you code">
          <p>
            State the brute force, its complexity, the bottleneck, and the pattern that removes it —{' '}
            <em>
              &quot;brute force is O(n²) because I recheck every pair; since the array is sorted I
              can move two pointers inward and never look back, O(n) time, O(1) space.&quot;
            </em>{' '}
            Interviewers grade that sentence as heavily as the code.
          </p>
        </Callout>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'Big-O measures growth, not time — drop constants, keep the dominant term.',
          'Read the constraint backwards: n ≤ 10⁵ rules out O(n²) and points you at sort, hash, or two pointers.',
          'Arrays give O(1) indexing and cache-friendly scans; every other operation costs a shift.',
          'Building a string with += inside a loop is O(n²) — collect into a list and join once.',
          'Two pointers: sorted input, pairs, or in-place with O(1) space. Never move a pointer backwards.',
          'Sliding window: contiguous ranges with a monotone constraint. Negatives usually kill it.',
          'Prefix sums: many range queries over static data, and "count subarrays with sum k" via a hash map.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A problem gives n ≤ 200,000 and a 1-second limit. Which complexity should you be aiming for?',
            options: ['O(n²) is fine', 'O(n log n) or better', 'O(2ⁿ) with pruning'],
            answer: 1,
            explanation:
              'n² would be 4×10¹⁰ operations — far beyond a second. n log n is about 3.5 million: comfortable. The constraint is the interviewer telling you to sort, use a heap, or find a linear pass.',
          },
          {
            question:
              'You must return the indices of two numbers in an UNSORTED array that sum to a target. Why is two pointers the wrong tool?',
            options: [
              'Two pointers only works on integers',
              'Sorting is required first, which destroys the original indices you must return',
              'Two pointers is O(n²)',
            ],
            answer: 1,
            explanation:
              'Two pointers needs sorted input, and sorting scrambles the indices the question asks for. A hash map of value → index solves it in one pass, O(n) time and O(n) space.',
          },
          {
            question:
              'Why does the sliding-window approach fail for "longest subarray with sum ≤ K" when the array contains negative numbers?',
            options: [
              'The window would be too large for memory',
              'Extending the window can decrease the sum, so shrinking from the left is no longer a valid repair',
              'Negative numbers cannot be summed incrementally',
            ],
            answer: 1,
            explanation:
              'The window relies on monotonicity: growing must push you further from the constraint so that shrinking fixes it. Negatives break that, so a valid answer can be skipped. Prefix sums plus a hash map is the correct tool.',
          },
          {
            question:
              'Appending to a dynamic array is called O(1) amortized rather than O(1). What is the difference?',
            options: [
              'They are the same thing written two ways',
              'Individual appends can be O(n) when the backing array resizes, but the total cost of n appends is O(n), so the per-append average is constant',
              'Amortized means it is O(1) only on average hardware',
            ],
            answer: 1,
            explanation:
              'Resizing copies every element, so that single append is O(n). Because capacity doubles, resizes get rarer as the array grows and the copying totals O(n) across n appends — constant per append when averaged.',
          },
          {
            question:
              'You need the sum of nums[i..j] for 10⁵ different (i, j) pairs on an array that never changes. Best approach?',
            options: [
              'Sum the slice per query — simple and fast enough',
              'Build a prefix-sum array once, then answer each query with one subtraction',
              'Sort the array first, then binary search each range',
            ],
            answer: 1,
            explanation:
              'Per-query summing is O(n) each → O(n·q), about 10¹⁰ operations. One O(n) prefix pass makes every query prefix[j+1] − prefix[i], O(1). If the array were being updated between queries, you would need a Fenwick or segment tree instead.',
          },
        ]}
      />

      <Callout variant="concept" icon={Lightbulb} title="Next">
        <p>
          Arrays make you scan. The next lesson is about the structures that let you stop scanning —
          hash maps for &quot;have I seen this?&quot;, stacks and queues for order, heaps for
          &quot;what is the smallest right now?&quot;
        </p>
      </Callout>

      <LessonPager />
    </article>
  );
}
