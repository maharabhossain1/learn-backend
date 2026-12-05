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
  title: 'Backend Thinking 05 — Authorization in DRF',
  description:
    'An investor approves their own KYC, staff demote superusers, guests read drafts: four DRF authorization traps and the default-deny habits that close them.',
};

export default function AuthorizationInDrfPage() {
  return (
    <article>
      <LessonHeader
        section="Backend Thinking · 05"
        title="Authorization in DRF"
        intro="The audited codebase got the hardest part of authorization right: every investor-owned queryset was filtered on request.user, and the audit could not read or modify another investor's data. And yet an investor could approve their own KYC, plain staff could lock superusers out, and guests could read unpublished drafts. Those are the DRF-specific traps this lesson is about — the places where 'the queryset is scoped' feels like authorization but isn't."
      />

      <ConceptBlock title="Trap 1: the ViewSet with no permission_classes">
        <CodeBlock
          code={`# settings
REST_FRAMEWORK = {"DEFAULT_PERMISSION_CLASSES": ["config.auth.HasApiPermission"]}  # app key only

class UserViewSet(viewsets.ModelViewSet):
    serializer_class = UserSerializer
    # ← no permission_classes: inherits "has the public app key"

    def get_queryset(self):
        u = self.request.user
        return User.objects.all() if u.is_staff else User.objects.filter(pk=u.pk)

    @action(detail=True, methods=["post"], url_path="kyc/approve")
    def kyc_approve(self, request, pk=None):          # meant for staff…
        user = self.get_object()                       # …but an investor's own row resolves fine
        user.id_verification.approve(by=request.user)
        return Response(status=200)`}
          language="python"
          className="mt-3"
        />
        <p>
          The author was thinking &quot;only staff see the approve button in the admin UI.&quot; But
          the API doesn&apos;t know about buttons. For an investor, <code>get_queryset</code>{' '}
          returns their own row, so <code>get_object()</code> on their own id succeeds, and the
          action runs. One request, KYC verified — even overturning a staff rejection.
        </p>
        <p>
          <strong>Default-deny:</strong> set the strictest sensible permission on the class, then
          loosen per action. Never rely on the global default for a ViewSet that mixes owner actions
          and staff actions.
        </p>
        <CodeBlock
          code={`class UserViewSet(viewsets.ModelViewSet):
    permission_classes = [HasApiPermission, IsAuthenticated]

    @action(detail=True, methods=["post"], url_path="kyc/approve",
            permission_classes=[HasApiPermission, IsAdminUser])
    def kyc_approve(self, request, pk=None): ...

# Belt and braces: a test that walks the router and fails if any
# @action whose name looks staff-only lacks IsAdminUser.`}
          language="python"
          className="mt-3"
        />
      </ConceptBlock>

      <ConceptBlock title="Trap 2: queryset scoping is not authorization for actions">
        <p>
          Queryset filtering answers &quot;<em>which objects</em> can this caller see?&quot;
          Permissions answer &quot;<em>what may this caller do</em> to them?&quot; They are
          different axes. An investor may <em>read</em> their own user row, may <em>update</em>{' '}
          their own phone number, and must never <em>approve</em> their own KYC. All three resolve
          the same object. Object ownership is necessary, not sufficient.
        </p>
        <p>
          A useful mental test for every custom <code>@action</code>: &quot;if the owner of this
          object called it on themselves, would that be OK?&quot; Approve, verify, settle, mark
          paid, change role — the answer is no, and the permission must say so explicitly.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Trap 3: every writable serializer field is a privilege">
        <p>
          For staff, the same ViewSet used an <code>AdminUserSerializer</code> where{' '}
          <code>is_active</code> and <code>is_staff</code> were writable. Plain staff could PATCH a{' '}
          <strong>superuser</strong> to <code>is_active=false</code> (their JWT immediately returned
          401), and could set <code>is_staff=true</code> on any account they controlled — minting
          staff logins that outlive the revocation of the original. <code>is_superuser</code>{' '}
          wasn&apos;t writable, so it wasn&apos;t escalation to the top role, but it let the lower
          role remove the higher role.
        </p>
        <CodeBlock
          code={`class AdminUserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "email", "full_name", "is_active", "is_staff"]
        read_only_fields = ["id", "email"]

    def validate(self, attrs):
        actor = self.context["request"].user
        target = self.instance
        if actor.is_superuser:
            return attrs
        if "is_staff" in attrs:
            raise PermissionDenied("Only superusers can change staff status.")
        if "is_active" in attrs and target and (target.is_staff or target.is_superuser):
            raise PermissionDenied("Only superusers can suspend staff accounts.")
        return attrs`}
          language="python"
          className="mt-3"
        />
        <p>
          The same trap produced the settlement bypass from lesson 01: the business-year serializer
          left <code>actual_profit</code>, <code>status</code> and <code>settled_at</code> writable
          to plain staff. Review habit: for every <code>ModelSerializer</code> used in an update,
          read <code>fields</code> as a list of permissions you are granting.{' '}
          <code>fields = &quot;__all__&quot;</code> on anything privileged is a finding by itself.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Trap 4: nested serializers skip the viewset's filter">
        <p>
          <code>ProjectUpdateViewSet</code> carefully hid <code>is_published=False</code> updates
          from non-staff. Then <code>ProjectDetailSerializer</code> declared{' '}
          <code>updates = ProjectUpdateSerializer(many=True)</code> — which serializes{' '}
          <code>project.updates.all()</code>, every row, for anyone. Guests got draft titles,
          content, author ids, and a working signed URL to the draft attachment.
        </p>
        <CodeBlock
          code={`class ProjectViewSet(viewsets.ReadOnlyModelViewSet):
    def get_queryset(self):
        updates = ProjectUpdate.objects.all()
        if not self.request.user.is_staff:
            updates = updates.filter(is_published=True)
        return Project.objects.prefetch_related(
            Prefetch("updates", queryset=updates)        # nested data obeys the same rule
        )`}
          language="python"
          className="mt-3"
        />
        <p>
          The same leak shape appears in exports (CSV includes fields the API hides), in{' '}
          <code>SerializerMethodField</code>s that run their own queries, and in admin list
          displays. Whenever a filter exists on an endpoint, ask: where else is this model
          serialized?
        </p>
      </ConceptBlock>

      <CompareTable
        caption="DRF authorization review checklist"
        columns={['Look at', 'Red flag', 'Fix']}
        rows={[
          [
            'ViewSet class',
            'No permission_classes; relies on a weak global default',
            'Class-level IsAuthenticated (or stricter), loosen per action',
          ],
          [
            '@action methods',
            'State-changing action an owner could call on themselves',
            'Explicit permission_classes=[IsAdminUser] (or role check) on the action',
          ],
          [
            'Update serializers',
            'Role, status, money, or timestamps writable; fields="__all__"',
            'read_only_fields + validate() with actor/target role rules',
          ],
          [
            'Nested serializers / exports',
            'Child relation serialized with .all()',
            'Prefetch with a caller-dependent queryset',
          ],
          [
            'Role hierarchy',
            'Lower role can modify higher-role accounts',
            'Compare actor and target roles in validate() / has_object_permission',
          ],
        ]}
      />

      <PracticeLab
        title="Practice: write the authorization matrix as tests"
        exercises={[
          {
            prompt:
              'For a ViewSet with actions list, retrieve, update, kyc_approve, write a parametrized pytest that checks every (role, action) pair against an expected status code.',
            hint: 'Roles: anonymous, owner, other investor, staff, superuser. One table of expectations, one test function.',
            solution:
              'import pytest\n\nMATRIX = [\n    # role,        method, url,                              expected\n    ("anon",       "get",  "/api/users/{own}/",               401),\n    ("owner",      "get",  "/api/users/{own}/",               200),\n    ("other",      "get",  "/api/users/{own}/",               404),\n    ("owner",      "patch","/api/users/{own}/",               200),\n    ("owner",      "post", "/api/users/{own}/kyc/approve/",   403),\n    ("staff",      "post", "/api/users/{own}/kyc/approve/",   200),\n    ("staff",      "patch","/api/users/{super}/",             403),  # is_active on superuser\n    ("superuser",  "patch","/api/users/{super}/",             200),\n]\n\n@pytest.mark.parametrize("role,method,url,expected", MATRIX)\ndef test_authz_matrix(api, users, role, method, url, expected):\n    if role != "anon":\n        api.force_authenticate(users[role])\n    url = url.format(own=users["owner"].id, super=users["superuser"].id)\n    body = {"is_active": False} if method == "patch" else {}\n    assert getattr(api, method)(url, body).status_code == expected',
            explanation:
              'A matrix test makes the policy visible in one place, and every new action forces a conscious row. Note "other" gets 404, not 403 — queryset scoping hides existence, which is correct.',
            language: 'python',
          },
          {
            prompt:
              'Write a meta-test that fails if any registered ViewSet has no explicit permission_classes attribute of its own.',
            hint: 'Iterate router.registry; check "permission_classes" in viewset.__dict__ (not inherited from APIView defaults).',
            solution:
              'from config.api_router import router\n\ndef test_every_viewset_declares_permissions():\n    missing = [\n        vs.__name__ for _, vs, _ in router.registry\n        if "permission_classes" not in vs.__dict__\n    ]\n    assert not missing, f"ViewSets relying on default permissions: {missing}"',
            explanation:
              'Cheap, fast, and it would have caught the KYC bug the day the ViewSet was written. Codify the review habit so it doesn’t depend on the reviewer remembering.',
            language: 'python',
          },
        ]}
      />

      <KeyTakeaways
        points={[
          'Default-deny: every ViewSet declares permission_classes; staff-only actions declare their own. Never rely on a weak global default.',
          'Queryset scoping answers "which objects", permissions answer "which actions". An owner resolving their own object must still be refused approve/verify/settle actions.',
          'Read every writable serializer field as a privilege grant. Role, status, money and timestamp fields need actor/target rules or read_only.',
          'Nested serializers and exports bypass viewset filters — use caller-dependent Prefetch querysets.',
          'Lower roles must not modify higher-role accounts; compare actor and target in validation.',
          'Encode the policy as a (role × action) test matrix plus a meta-test that every ViewSet declares permissions.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'An investor calls POST /api/orders/{own_id}/mark-refunded/. get_queryset returns only the caller’s orders. The action has no permission_classes. What happens?',
            options: [
              '404, because the queryset hides it',
              'The action runs on their own order — the queryset includes it, and nothing restricts the action to staff',
              '403, because DRF actions default to IsAdminUser',
            ],
            answer: 1,
            explanation:
              'Ownership makes get_object succeed. Only an explicit permission on the action stops an owner from performing staff operations on their own records.',
          },
          {
            question:
              'A staff "edit user" serializer has fields = ["email", "is_active", "is_staff"]. What should concern you first?',
            options: [
              'Email should be read-only for GDPR',
              'Any staff member can grant staff and deactivate superusers — the serializer has no actor/target role rules',
              'The serializer is missing an id field',
            ],
            answer: 1,
            explanation:
              'Writable role and activation fields are privilege grants. The lower role must not be able to modify the higher role.',
          },
          {
            question:
              'Draft blog posts are hidden by PostViewSet. AuthorSerializer (public) has posts = PostSerializer(many=True). Are drafts safe?',
            options: [
              'Yes, PostViewSet filters them',
              'No — the nested serializer renders author.posts.all(), drafts included; filter the nested relation with a Prefetch',
              'Yes, as long as the frontend doesn’t display them',
            ],
            answer: 1,
            explanation:
              'Filters live on querysets, not on models. Every path that serializes the model needs the same filter.',
          },
          {
            question:
              'Why should an investor requesting another investor’s object typically get 404 rather than 403?',
            options: [
              '404 is faster to compute',
              'Queryset scoping hides the object’s existence, so ids cannot be enumerated to learn which exist',
              '403 is reserved for anonymous users',
            ],
            answer: 1,
            explanation:
              'Scoped querysets naturally produce 404 for others’ objects; that is the desired behaviour. 403 is for "you can see it but cannot do this".',
          },
          {
            question: 'Which single CI check would have caught the self-approved KYC bug earliest?',
            options: [
              'A linter rule against print statements',
              'A meta-test asserting every registered ViewSet declares its own permission_classes',
              'Increasing test coverage to 90%',
            ],
            answer: 1,
            explanation:
              'Coverage doesn’t test authorization intent. The meta-test fails the moment a ViewSet relies on the default.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
