import { isDeepStrictEqual } from 'node:util';

const rich = (text) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }]
});

function step(instruction, { commands = [], expected = [], path } = {}) {
  return { content: rich(instruction), commands, expected_outputs: expected, warnings: [], information: [], checklist: [], ...(path && { path }) };
}

const inspectIp = 'ipconfig /all';
const flushDns = 'ipconfig /flushdns';
const driveSpace = 'Get-Volume | Select-Object DriveLetter, SizeRemaining, Size';
const showPrinters = 'Get-Printer | Select-Object Name, PrinterStatus, PortName';
const checkSpooler = 'Get-Service -Name Spooler';
const windowsVersion = 'winver';
const dnsLookup = 'nslookup example.com';

const guides = [
  {
    title: 'Wi-Fi not connecting',
    slug: 'wi-fi-not-connecting',
    category_id: 'networking',
    short_description: 'Find where a wireless connection breaks, from the Wi-Fi radio to name resolution.',
    problem: 'The client cannot join a wireless network or can join it but cannot reach websites.',
    symptoms: ['Wi-Fi network missing', 'Connected, no internet', 'Websites fail to load'],
    causes: ['Wi-Fi disabled', 'Network-wide outage', 'Missing DHCP lease', 'Stale DNS cache'],
    tags: ['Wi-Fi', 'wifi', 'wireless', 'internet', 'DNS', 'DHCP'],
    tools: ['Windows Settings', 'Command Prompt'],
    decision: {
      question: 'Can another device connect to this Wi-Fi network and reach the internet?',
      yes_path: 'Client PC checks',
      no_path: 'Shared network checks'
    },
    steps: [
      step('Check that Wi-Fi is on and airplane mode is off. Ask the client to select their usual network and record any connection error.'),
      step('Turn off mobile data on a second device. Select the same Wi-Fi network and try opening a known working website. Record whether it can join the network and load the site.'),
      step('On the client PC, inspect the wireless adapter in Command Prompt. Note its IPv4 address, gateway and DNS servers. If a DHCP network gives the adapter a 169.254.x.x address, reconnect and check for a new lease.', { path: 'yes', commands: [inspectIp] }),
      step('If the PC has a working IP connection but sites fail by name, look up a known hostname. When the DNS server answers but the PC still uses a stale address, clear its resolver cache in an elevated Command Prompt and retry the site.', { path: 'yes', commands: [dnsLookup, flushDns] }),
      step('Check whether both devices can see and join the expected Wi-Fi network. If the network is missing, check the access point for power and confirm its network cable is seated. Report any equipment fault to the network owner.', { path: 'no' }),
      step('If devices join Wi-Fi but cannot load a site, check whether the network requests sign-in. Compare with a wired device on the same network if available. Record any wired failure or router internet-status warning and give the network owner those results.', { path: 'no' }),
      step('Ask the client to reconnect to Wi-Fi and open the original service, then a second known site. Record both results and any remaining error in the support case.')
    ],
    resolution: 'Record which change restored access. For an unresolved case, include the connection error and whether other devices were affected.',
    verification: ['The PC is connected to the intended Wi-Fi network.', 'The client can reach their original service.']
  },
  {
    title: 'Slow Windows PC',
    slug: 'slow-windows-pc',
    category_id: 'hardware',
    short_description: 'Identify the resource that slows the client’s usual task and measure the improvement.',
    problem: 'Apps respond slowly, startup takes longer than usual, or the PC pauses during routine work.',
    symptoms: ['Slow PC', 'Lag or freezing', 'Long startup'],
    causes: ['High memory use', 'A busy disk or CPU', 'Low free storage', 'Unneeded startup apps'],
    tags: ['performance', 'slow computer', 'startup', 'memory', 'disk'],
    tools: ['Task Manager', 'PowerShell'],
    steps: [
      step('Ask which task feels slow and when it started. Reproduce it once with the client and record how long it takes.'),
      step('Open Task Manager with Ctrl+Shift+Esc. While the task runs, sort Processes by CPU, Memory and Disk. Record the busiest application and any resource that stays near capacity.'),
      step('Check free space on the Windows drive. If space is low, review the Storage settings with the client and remove only files they identify as disposable.', { commands: [driveSpace] }),
      step('Address the observed cause. Ask the client to save work before closing a busy, unused app. For a startup delay, review Startup apps together and disable an optional app the client recognizes.'),
      step('Repeat the same timed task. If performance is still poor, record the timings, resource readings and affected application for further diagnosis.')
    ],
    resolution: 'Document the bottleneck, the change and the before-and-after timings.',
    verification: ['The same task was timed again.', 'The client confirms that performance is acceptable.']
  },
  {
    title: 'Printer offline or not printing',
    slug: 'printer-offline-or-not-printing',
    category_id: 'printers',
    short_description: 'Trace a missing printout through the printer, Windows queue and client application.',
    problem: 'A document is sent to print, but the printer is offline or the job stays in the queue.',
    symptoms: ['Printer offline', 'Job stuck in queue', 'No printed output'],
    causes: ['Wrong printer selected', 'Disconnected printer', 'Paused queue', 'Print Spooler stopped'],
    tags: ['printer', 'print queue', 'spooler', 'offline'],
    tools: ['Printers & scanners', 'PowerShell'],
    steps: [
      step('Check the printer display, paper, power and connection. For a shared printer, ask whether another user can print to the same device.'),
      step('Open Printers & scanners or list installed printers in PowerShell. Match the name and port to the physical printer. Select that printer in the client application.', { commands: [showPrinters] }),
      step('Open the selected print queue. Check for a paused queue or a stalled job. Resume a paused queue when appropriate. Confirm ownership before cancelling and resending a stuck job.'),
      step('If the queue will not open, check the Print Spooler status in PowerShell. If it is stopped, use Services to start it with authorized administrator access.', { commands: [checkSpooler], expected: ['A running Print Spooler reports Running.'] }),
      step('Use Printer properties to print a test page. If it prints, try one page from the original application. Note which test failed if the client still cannot print.')
    ],
    resolution: 'Record the printer, queue status and corrective action. Include the test-page result if the device needs service.',
    verification: ['A Windows test page prints.', 'A page from the original application reaches the correct printer.']
  },
  {
    title: 'Windows Update errors',
    slug: 'windows-update-errors',
    category_id: 'windows-os',
    short_description: 'Capture an update error, check installation requirements and verify the retry.',
    problem: 'Windows reports that an update failed to download or install.',
    symptoms: ['Update failed', 'Installation error code', 'Update repeatedly offered'],
    causes: ['Interrupted download', 'Insufficient storage', 'Pending restart'],
    tags: ['Windows errors', 'Windows Update', 'installation', 'error code'],
    tools: ['Windows Settings', 'Get Help'],
    steps: [
      step('Open Windows Update and its update history. Record the failed update name or KB number, the exact error code and when the failure occurred. Run winver to record the Windows build.', { commands: [windowsVersion] }),
      step('Check the Windows drive for enough free space and confirm that the PC can access its usual network. For an organization-managed PC, check whether IT controls the update schedule.'),
      step('If Windows requests a restart, have the client save their work and agree on a restart time. After restarting, return to Windows Update and check again.'),
      step('If the failure repeats, run the Windows Update troubleshooter from Get Help. Record the findings, retry the affected update and let the installation finish.'),
      step('Check update history for a successful installation of the same update. If it still fails, record the KB number, Windows build and repeated error code for escalation.')
    ],
    resolution: 'Record whether the specific update installed successfully or which error persists.',
    verification: ['Update history shows the outcome for the affected update.', 'Any requested restart has completed.']
  }
];

const commands = [
  ['Network configuration', inspectIp, 'CMD', 'List the addressing, gateway and DNS configuration of each adapter. Read the active wireless or Ethernet adapter.', ['networking', 'DHCP']],
  ['Clear the DNS cache', flushDns, 'CMD', 'Clear the local DNS resolver cache from an elevated prompt when testing stale name records. Retry the affected hostname afterward.', ['networking', 'DNS']],
  ['Look up a hostname', dnsLookup, 'CMD', 'Ask the configured DNS server for an address. Replace example.com with the hostname the client cannot reach.', ['networking', 'DNS']],
  ['Check available disk space', driveSpace, 'PowerShell', 'List volumes with their available and total size in bytes. Find the drive that contains Windows.', ['storage', 'performance']],
  ['List installed printers', showPrinters, 'PowerShell', 'List installed printer queues, their reported status and the port assigned to each queue.', ['printers', 'hardware']],
  ['Check the Print Spooler', checkSpooler, 'PowerShell', 'Show whether the Windows service that queues print jobs is running.', ['printers', 'services']],
  ['Identify the Windows build', windowsVersion, 'CMD', 'Open About Windows to read the edition, version and OS build for an update case.', ['Windows', 'updates']]
];

// Only replace the original published starter if the live record still matches
// its sole seed-history snapshot. The former snapshot and case checklists stay intact.
export async function upgradeStarterWifi(tx, db) {
  const ref = db.collection('articles').doc('KB-0001');
  const article = (await tx.get(ref)).data();
  if (article?.version !== 1 || article.status !== 'published' || article.content?.decision ||
      article.content?.slug !== 'wi-fi-not-connecting' || article.status_history?.length !== 1 ||
      article.status_history[0].actor_id !== 'starter-library') return false;
  const history = db.collection('article_history');
  const { docs } = await tx.get(history.where('article_id', '==', ref.id));
  const initial = docs.length === 1 ? docs[0].data() : null;
  if (initial?.actor_id !== 'starter-library' || initial.action !== 'publish' ||
      !isDeepStrictEqual(initial.snapshot, article)) return false;

  const { decision, steps } = guides[0];
  const content = { ...article.content, decision, steps };
  const timestamp = new Date().toISOString();
  const next = {
    ...article, content, updated_at: timestamp, version: 2,
    published: { ...article.published, content, updated_at: timestamp, version: 2 },
    status_history: [...article.status_history, { status: 'published', actor_id: 'starter-library', at: timestamp }]
  };
  tx.set(ref, next);
  tx.create(history.doc(), {
    article_id: ref.id, actor_id: 'starter-library', action: 'publish', at: timestamp,
    note: 'Added separate checks for client PC and shared network issues.', snapshot: next
  });
  return true;
}

// Called inside the transaction that creates a new local workspace.
export function writeStarterLibrary(tx, db) {
  const timestamp = new Date().toISOString();
  for (const [index, guide] of guides.entries()) {
    const id = 'KB-' + String(index + 1).padStart(4, '0');
    const content = {
      ...guide,
      problem: rich(guide.problem), resolution: rich(guide.resolution),
      operating_systems: ['Windows 11', 'Windows 10'], prerequisites: [], subcategory_id: null, related_article_ids: []
    };
    const article = {
      id, content, created_at: timestamp, updated_at: timestamp, version: 1, status: 'published',
      published: { content, updated_at: timestamp, version: 1 },
      status_history: [{ status: 'published', actor_id: 'starter-library', at: timestamp }]
    };
    tx.create(db.collection('articles').doc(id), article);
    tx.create(db.collection('article_history').doc(), {
      article_id: id, actor_id: 'starter-library', action: 'publish', at: timestamp, note: '', snapshot: article
    });
  }
  for (const [name, command, platform, description, tags] of commands) {
    const ref = db.collection('commands').doc();
    tx.create(ref, { id: ref.id, name, command, platform, description, tags, archived: false, created_at: timestamp, updated_at: timestamp });
  }
  return guides.length + 1;
}
