import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { SshTunnelViz } from '@/components/features/learn/ssh-tunnel-viz';
import { SshJumpVsAgent3D } from '@/components/features/learn/three/ssh';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'SSH',
  description:
    'How SSH authenticates, multiplexes channels, tunnels ports, and what agent forwarding actually risks.',
};

export default function SshPage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 13"
        title="SSH — Secure Shell at the Protocol Level"
        intro="SSH is the tool every engineer uses and the protocol almost none understand. Knowing it as a protocol — how key exchange works, what channels are, why agent forwarding is dangerous — makes you faster at debugging, better at hardening, and able to do things with SSH most people think require a VPN."
      />

      <ConceptBlock title="Three layers inside one protocol">
        <p>
          SSH is a stack of three distinct sub-protocols layered on top of each other, each with a
          specific job:
        </p>
        <p>
          <strong>Transport layer</strong>: runs over TCP port 22. Negotiates algorithms, performs
          the key exchange, establishes a shared secret, and then provides an encrypted +
          integrity-protected channel. After this layer completes, all subsequent traffic is
          unreadable to anyone on the network. The server is authenticated during this phase.
        </p>
        <p>
          <strong>User authentication layer</strong>: runs inside the encrypted tunnel. The client
          proves its identity to the server — via password, public key, or other methods. The server
          is already authenticated by this point; now the user is authenticated.
        </p>
        <p>
          <strong>Connection layer</strong>: the actual application protocol. Multiplexes multiple
          logical <strong>channels</strong> over the single encrypted connection. One channel is
          your interactive shell. Another might be a forwarded port. A third might be an X11 window.
          All share one TCP connection.
        </p>
        <p>
          Most SSH debugging problems make sense once you know which layer is failing. An{' '}
          <em>algorithm negotiation failed</em> error is transport layer. A{' '}
          <em>permission denied (publickey)</em> is authentication layer. A{' '}
          <em>channel 3: open failed</em> is connection layer.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Key exchange and how the server is authenticated">
        <p>
          Before any credentials are sent, SSH needs a shared secret that nobody else knows — even
          though the connection started on an untrusted network. This is the key exchange. Modern
          SSH uses <strong>Curve25519 Diffie-Hellman</strong> (ECDH): both sides generate a random
          key pair, exchange public keys, and each derives the same shared secret without ever
          transmitting it. An eavesdropper who captures the exchange cannot derive the secret.
        </p>
        <p>
          But a key exchange alone doesn&apos;t prevent a man-in-the-middle. If an attacker
          intercepts the connection and poses as the server, the key exchange succeeds — with the
          attacker. This is where the <strong>host key</strong> comes in. The server signs the key
          exchange output with its private host key (an <code>ed25519</code> or ECDSA key stored in{' '}
          <code>/etc/ssh/ssh_host_*</code>). The client verifies this signature against the
          server&apos;s public host key.
        </p>
        <p>
          Where does the client get the server&apos;s public key? From{' '}
          <code>~/.ssh/known_hosts</code>. The first time you connect to a new host, SSH asks you to
          confirm the key fingerprint (TOFU — Trust On First Use). If you type <code>yes</code>{' '}
          without verifying the fingerprint, you&apos;re vulnerable to MITM on that first
          connection. The right way: verify the fingerprint out-of-band (from the cloud
          provider&apos;s console, your infrastructure-as-code output, or a trusted colleague). Once
          stored, any future MITM is caught immediately — which is why SSH warns loudly when a host
          key changes.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Public key authentication — why it is safer than passwords">
        <p>
          Password authentication sends (your password, encrypted) to the server. The server hashes
          and compares. This has two problems: weak passwords are brute-forceable, and a compromised
          server learns your password, which you might reuse elsewhere.
        </p>
        <p>
          Public key authentication never sends your private key — or any secret — over the wire.
          Here is exactly what happens:
        </p>
        <p>
          You have a key pair: <code>~/.ssh/id_ed25519</code> (private, never leaves your machine)
          and <code>~/.ssh/id_ed25519.pub</code> (public, put on the server in{' '}
          <code>~/.ssh/authorized_keys</code>). During authentication, the server sends a challenge:
          a random blob of bytes. Your SSH client signs the challenge with your private key. The
          server verifies the signature with your public key from <code>authorized_keys</code>. If
          it verifies, you&apos;re authenticated.
        </p>
        <p>
          The private key never travels. A compromised server learns nothing reusable. A brute-force
          attack is impossible — an ed25519 key has 128 bits of security. The server never needs to
          store your password.
        </p>
        <p>
          Key algorithms in order of preference: <strong>ed25519</strong> (fastest, smallest keys,
          modern, use this), <strong>ecdsa</strong> (fine), <strong>RSA 4096</strong> (legacy, still
          used for compatibility). Avoid DSA — it&apos;s broken and removed in OpenSSH 7.0+.
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="SSH public key authentication"
        leftActor="Client"
        rightActor="Server"
        steps={[
          {
            from: 'left',
            label: 'TCP connect + transport layer setup',
            detail:
              'Diffie-Hellman key exchange runs. Both sides derive the shared secret. The server signs the exchange with its host key. Client verifies against known_hosts. All traffic is now encrypted.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'SSH_MSG_USERAUTH_REQUEST (publickey)',
            detail:
              'Client sends: "I want to authenticate as user \'ubuntu\' using public key ed25519 <fingerprint>." This is a pre-auth check — the server confirms it would accept this key before the client does the signing work.',
          },
          {
            from: 'right',
            label: 'SSH_MSG_USERAUTH_PK_OK',
            detail:
              'Server: "Yes, I have that public key in authorized_keys. Proceed." If the key is not in authorized_keys, you get permission denied here — before any signing.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'SSH_MSG_USERAUTH_REQUEST + signature',
            detail:
              'Client signs a message containing: session ID + username + service name + key. The private key never leaves the client. Only the signature is sent.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'SSH_MSG_USERAUTH_SUCCESS',
            detail:
              'Server verifies the signature with the stored public key. Match = authenticated. The session is now open. No secret was transmitted.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'SSH_MSG_CHANNEL_OPEN (session)',
            detail:
              'Connection layer: client opens a "session" channel. The server allocates a PTY and starts your shell. Now you\'re in.',
          },
        ]}
      />

      <ConceptBlock title="Port forwarding — the most underused SSH feature">
        <p>
          SSH channels can forward TCP connections. This lets you route traffic securely through the
          SSH tunnel without a VPN. There are three types, and they solve completely different
          problems:
        </p>
        <p>
          <strong>Local forwarding</strong> (<code>-L local_port:remote_host:remote_port</code>):
          opens a port on your local machine. Traffic to that port travels through the SSH tunnel
          and exits at the SSH server, then connects to <code>remote_host:remote_port</code>. Use
          case: your local machine can reach the SSH server but not the database (e.g., RDS in a
          private subnet). Run <code>ssh -L 5433:rds.internal:5432 bastion</code> and connect your
          local <code>psql</code> to <code>localhost:5433</code>. The connection to RDS originates
          from the bastion, inside the VPC.
        </p>
        <p>
          <strong>Remote forwarding</strong> (<code>-R remote_port:local_host:local_port</code>):
          opens a port on the <em>remote</em> SSH server. Traffic to that remote port is forwarded
          through the tunnel to your local machine. Use case: you want to expose a service running
          on your laptop to a remote server (webhook debugging, demoing a local dev server, or
          letting a CI runner reach your local test database). This is what ngrok does — it&apos;s
          just a managed SSH remote forward.
        </p>
        <p>
          <strong>Dynamic forwarding</strong> (<code>-D local_port</code>): opens a SOCKS5 proxy on
          your local machine. Any application that supports SOCKS5 can route all its traffic through
          the SSH tunnel, with the SSH server as the egress point. This is a full-tunnel proxy —
          equivalent to a simple VPN — without installing VPN software on either end. Configure your
          browser to use <code>SOCKS5 localhost:1080</code> and all browser traffic exits from the
          SSH server.
        </p>
      </ConceptBlock>

      <SshTunnelViz />

      <Predict
        question="You run ssh -J bastion.example.com private.internal. Which machine performs the key exchange and host-key check with private.internal — and signs with your private key?"
        options={[
          'The bastion — it connects to private.internal on your behalf',
          'Your laptop — the bastion only relays a TCP byte stream',
          'Both — the bastion authenticates first, then your laptop',
          'Nobody — ProxyJump skips host-key checks for internal hosts',
        ]}
        answer={1}
        explanation="ProxyJump asks the bastion for a plain TCP pipe to private.internal:22, then runs a full SSH session from your laptop through it. The bastion carries ciphertext it cannot read. In the 3D scene after the agent-forwarding section, connect in ProxyJump mode and follow the thin green session #2 all the way from your laptop."
      />

      <ConceptBlock title="ProxyJump — chaining through bastions">
        <p>
          In most production setups, servers in a private subnet are not directly reachable. You SSH
          to a bastion host (a jump box) in a public subnet, then SSH from there to the private
          host. The naive approach is to SSH to the bastion and then SSH again from within that
          session. <strong>ProxyJump is better</strong>.
        </p>
        <p>
          <code>ssh -J bastion.example.com private.internal</code> tells SSH to connect through the
          bastion as a transparent TCP relay. From your machine to <code>private.internal</code> is
          one end-to-end SSH session — the bastion just forwards bytes without seeing your session.
          Your local SSH client performs key exchange directly with the private host. Your private
          key is used on your local machine, not on the bastion.
        </p>
        <p>
          Put it in <code>~/.ssh/config</code> to make it permanent:
        </p>
        <p>
          <code>Host private.internal</code>
          <br />
          <code>&nbsp;&nbsp;ProxyJump bastion.example.com</code>
          <br />
          <code>&nbsp;&nbsp;User ubuntu</code>
          <br />
          <code>&nbsp;&nbsp;IdentityFile ~/.ssh/id_ed25519</code>
        </p>
        <p>
          Now <code>ssh private.internal</code> jumps automatically. You can chain: ProxyJump
          accepts a comma-separated list of bastions.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Agent forwarding — the risk everyone ignores">
        <p>
          SSH agent forwarding (<code>-A</code>) lets you use your local SSH agent on a remote
          machine. If you SSH to a bastion with <code>-A</code> and then SSH from the bastion to a
          private host, the private host can use your local keys for authentication — without your
          key ever being copied to the bastion.
        </p>
        <p>
          This sounds ideal. It is also a significant security risk. When agent forwarding is
          enabled, the SSH agent socket on the remote machine allows{' '}
          <em>any process running as root on that machine</em> to issue signing requests to your
          local agent. A compromised bastion host — or a root-equivalent user on it — can use your
          agent to authenticate as you to any other system your key can reach. You&apos;re extending
          your trust boundary to a server you don&apos;t control.
        </p>
        <p>
          The safe alternative is <strong>ProxyJump</strong> — the bastion sees only opaque TCP
          bytes; it never has agent access. Use agent forwarding only to machines you fully trust.
          Use ProxyJump for bastions.
        </p>
      </ConceptBlock>

      <Predict
        question="You ssh -A into the bastion, then ssh app.internal from there. Meanwhile an attacker has root on the bastion. While your session is open, what can they do?"
        options={[
          'Nothing — your private key never left your laptop',
          'Copy ~/.ssh/id_ed25519 from the bastion and use it later',
          'Use your forwarded agent socket to log in as you to any server your key is trusted on',
          'Only read the bastion’s own logs',
        ]}
        answer={2}
        explanation="The key file is never copied — but it doesn't need to be. Root can point SSH_AUTH_SOCK at your forwarded socket and your laptop's agent will sign their login. Run both modes below, then toggle 'Root on bastion': with -A a red session opens to db.internal; with -J the attacker sees only ciphertext."
      >
        <SshJumpVsAgent3D />
      </Predict>

      <ConceptBlock title="SSH hardening — the checklist that matters">
        <p>
          The default SSH configuration is not production-ready. In{' '}
          <code>/etc/ssh/sshd_config</code>:
        </p>
        <p>
          <strong>Disable password authentication:</strong> <code>PasswordAuthentication no</code>.
          This eliminates brute-force and credential stuffing entirely. No password, nothing to
          guess. Only after ensuring all legitimate users have public keys in{' '}
          <code>authorized_keys</code>.
        </p>
        <p>
          <strong>Disable root login:</strong> <code>PermitRootLogin no</code>. Log in as a non-root
          user and <code>sudo</code>. Every action is attributable to a specific user and logged by
          sudo.
        </p>
        <p>
          <strong>Restrict users:</strong> <code>AllowUsers ubuntu deploy-bot</code>. An explicit
          allowlist means newly created system users can&apos;t accidentally SSH in.
        </p>
        <p>
          <strong>Use modern algorithms only:</strong> <code>KexAlgorithms curve25519-sha256</code>,{' '}
          <code>HostKeyAlgorithms ssh-ed25519</code>,{' '}
          <code>Ciphers chacha20-poly1305@openssh.com,aes256-gcm@openssh.com</code>. Disable old
          algorithms like diffie-hellman-group1 (Logjam attack), arcfour (RC4, broken), and
          hmac-md5.
        </p>
        <p>
          <strong>SSH multiplexing:</strong> <code>ControlMaster auto</code>,{' '}
          <code>ControlPath ~/.ssh/sockets/%r@%h-%p</code>, <code>ControlPersist 10m</code>. Reuses
          one SSH connection for multiple sessions. Second <code>ssh</code> or <code>scp</code> to
          the same host is instant — no new handshake. Critical for scripting and Ansible.
        </p>
        <p>
          <strong>Rate limiting at the network level:</strong> configure your firewall to allow SSH
          only from specific IP ranges. No firewall rule should expose port 22 to{' '}
          <code>0.0.0.0/0</code> in production.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="SSH auth methods compared"
        columns={['Property', 'Password auth', 'Public key auth']}
        rows={[
          ['Secret transmitted', 'Yes — encrypted password', 'Never — only a signature'],
          [
            'Server compromise impact',
            'Password potentially exposed',
            'Only public key exposed (useless alone)',
          ],
          ['Brute-forceable', 'Yes — weak passwords crack fast', 'No — 128-bit security minimum'],
          [
            'Requires server storage',
            'Password hash in /etc/shadow',
            'Public key in authorized_keys',
          ],
          ['Works without network', 'No', 'Yes — key is local'],
          [
            'Usable in automation',
            'Dangerous — password in config/env',
            'Safe — key in ~/.ssh or secrets manager',
          ],
          ['Revocation', 'Change password on server', 'Remove public key from authorized_keys'],
        ]}
      />

      <KeyTakeaways
        points={[
          'SSH has three sub-protocols: transport (key exchange + encryption), user auth (inside the tunnel), connection (channel multiplexing).',
          'The Diffie-Hellman key exchange derives a shared secret without transmitting it. The host key signature prevents MITM during exchange.',
          'known_hosts is the trust anchor. TOFU on first connect is the weak point — verify fingerprints out-of-band.',
          'Public key auth: the server sends a challenge; the client signs it. The private key never leaves the client. A compromised server learns nothing reusable.',
          'Local forward (-L): bring a remote service to your laptop. Remote forward (-R): expose a local service to a remote host. Dynamic (-D): SOCKS5 proxy through the SSH server.',
          'ProxyJump (-J) chains through bastions with end-to-end encryption — the bastion only forwards bytes, never sees your session.',
          'Agent forwarding (-A) lets a remote machine use your local agent. A root-compromised bastion can then use your agent to authenticate anywhere your key works.',
          'Hardening checklist: PasswordAuthentication no, PermitRootLogin no, AllowUsers explicit list, modern algorithms only, firewall SSH to known IPs.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'You connect to a server for the first time and SSH warns: "The authenticity of host can\'t be established. Are you sure you want to continue?" What is the correct action?',
            options: [
              'Type yes — this is just a one-time setup warning',
              "Verify the fingerprint against the server's known value (cloud console, IaC output, colleague) before typing yes",
              'Cancel and use a different authentication method that does not show this warning',
            ],
            answer: 1,
            explanation:
              'TOFU (Trust On First Use) is the weak point. If you type yes without verifying, a MITM on that first connection can steal your credentials and session. The fingerprint must be verified out-of-band. Once stored in known_hosts, future MITMs are caught.',
          },
          {
            question:
              'You run: ssh -L 5433:prod-db.internal:5432 bastion.example.com. What does this do?',
            options: [
              'Exposes your local port 5432 on the bastion at port 5433',
              'Opens localhost:5433 on your machine; connections there tunnel to bastion and then to prod-db.internal:5432',
              'Creates a SOCKS5 proxy on localhost:5433',
            ],
            answer: 1,
            explanation:
              '-L is local forwarding: the port opens on your local machine. Traffic to localhost:5433 goes through the encrypted tunnel to the bastion, exits there, and connects to prod-db.internal:5432. Your machine can now reach a database that only the bastion can reach.',
          },
          {
            question:
              'You SSH to a bastion with -A (agent forwarding) enabled. The bastion is later compromised. What can the attacker do?',
            options: [
              "Read your private key from the bastion's memory",
              "Use your SSH agent socket on the bastion to authenticate as you to any server your key can reach — even while you're connected",
              'Nothing — the private key never left your machine',
            ],
            answer: 1,
            explanation:
              'Agent forwarding creates an agent socket on the remote host. Any root-level process can issue signing requests to that socket, which your local agent will sign. The attacker cannot extract your key, but they can use it for authentication as long as the agent socket exists.',
          },
          {
            question:
              'A server returns "permission denied (publickey)" immediately. You have the correct key. What should you check first?',
            options: [
              'The SSH port — it might not be 22',
              "That your public key is in the correct user's ~/.ssh/authorized_keys on the server and the file permissions are correct (600)",
              "The server's TLS certificate",
            ],
            answer: 1,
            explanation:
              'Permission denied at the auth layer (after the transport handshake) means the key was not accepted. Common causes: public key not in authorized_keys, wrong username, authorized_keys permissions too open (must be 600, not world-readable), or SSH daemon configured to reject that key algorithm. Run ssh -vvv for the exact rejection reason.',
          },
          {
            question:
              'Why is ProxyJump (-J) safer than SSH agent forwarding for reaching servers behind a bastion?',
            options: [
              'ProxyJump encrypts traffic; agent forwarding does not',
              'With ProxyJump, the bastion only forwards opaque TCP bytes and never has access to your SSH agent or session keys',
              'ProxyJump uses a different port so firewalls cannot intercept it',
            ],
            answer: 1,
            explanation:
              'ProxyJump makes the bastion a dumb TCP relay — it sees only encrypted bytes and has no agent socket. Agent forwarding (-A) gives the bastion an active socket it can use to sign authentication requests. A compromised bastion with ProxyJump cannot impersonate you; with -A it can.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
