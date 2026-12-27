// ═══════════════════════════════════════════════════════════════
// 1. DEPENDENCIES — pinned so appkit + adapter are the same version
// ═══════════════════════════════════════════════════════════════
const APPKIT_VERSION = '1.8.24';
const ETHERS_VERSION = '6.13.4';

let createAppKit, EthersAdapter, mainnet;
let BrowserProvider, JsonRpcProvider, Contract;

async function loadDeps() {
  const [appkit, adapter, networks, ethers] = await Promise.all([
    import(`https://esm.sh/@reown/appkit@${APPKIT_VERSION}`),
    import(`https://esm.sh/@reown/appkit-adapter-ethers@${APPKIT_VERSION}`),
    import(`https://esm.sh/@reown/appkit@${APPKIT_VERSION}/networks`),
    import(`https://esm.sh/ethers@${ETHERS_VERSION}`)
  ]);
  createAppKit   = appkit.createAppKit;
  EthersAdapter  = adapter.EthersAdapter;
  mainnet        = networks.mainnet;
  BrowserProvider = ethers.BrowserProvider;
  JsonRpcProvider = ethers.JsonRpcProvider;
  Contract        = ethers.Contract;
}

// ═══════════════════════════════════════════════════════════════
// 2. CONFIG
// ═══════════════════════════════════════════════════════════════
const CONFIG = {
  // Public projectId that Reown documents as localhost-only for testing.
  // Swap in your own once the modal opens.
  projectId: 'b56e18d47c72ab683b10814fe9495694',
  contract: '0x0000000000000000000000000000000000000000',
  chainId: 1,
  explorer: 'https://etherscan.io',
  rpc: 'https://mainnet.infura.io/v3/d2870b839c5f497c94f02dfaccc518e2',
  abi: [
    'function claim() external',
    'function hasClaimed(address user) view returns (bool)'
  ]
};

const DEMO = /^0x0{40}$/i.test(CONFIG.contract);

// ═══════════════════════════════════════════════════════════════
// 3. STATE + ELEMENTS
// ═══════════════════════════════════════════════════════════════
const state = {
  address: null,
  connected: false,
  claimed: false,
  claiming: false,
  modalReady: false,
  modalError: null
};

const claimBtn   = document.getElementById('claimBtn');
const microText  = document.getElementById('microText');
const statusEl   = document.getElementById('status');
const statusMsg  = document.getElementById('statusMsg');
const statusLink = document.getElementById('statusLink');
const walletPill = document.getElementById('walletPill');
const pillAddr   = document.getElementById('pillAddr');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function showFatal(message) {
  console.error('[AppKit fatal]', message);
  state.modalError = message;
  if (microText) microText.textContent = message;
  if (statusEl) {
    statusEl.hidden = false;
    statusEl.className = 'status error';
    statusMsg.textContent = message;
  }
  if (claimBtn) {
    claimBtn.disabled = true;
    claimBtn.innerHTML = '<span>Unavailable</span>';
  }
}

// ═══════════════════════════════════════════════════════════════
// 4. INIT — with visible error handling
// ═══════════════════════════════════════════════════════════════
let modal = null;

async function init() {
  // file:// has origin "null" → AppKit rejects it as Invalid App Configuration
  if (window.location.protocol === 'file:') {
    showFatal('Open this page over http://localhost, not file://.');
    return;
  }

  try {
    await loadDeps();
  } catch (e) {
    showFatal('Failed to load AppKit modules: ' + (e.message || e));
    return;
  }

  try {
    const metadata = {
      name: 'Tesla Group & Trade-In Offers',
      description: 'Claim your $500 Tesla purchase discount.',
      url: window.location.origin,
      icons: ['https://www.tesla.com/favicon.ico']
    };

    modal = createAppKit({
      adapters: [new EthersAdapter()],
      networks: [mainnet],
      metadata,
      projectId: CONFIG.projectId,
      features: { analytics: false }
    });

    window.appKit = modal;

    if (!modal || typeof modal.open !== 'function') {
      showFatal('AppKit returned an invalid modal instance. Check version alignment.');
      return;
    }

    state.modalReady = true;
    console.log('[AppKit] initialized', modal);

    // Watch for connection changes
    if (typeof modal.subscribeProvider === 'function') {
      modal.subscribeProvider(({ address, isConnected }) => {
        if (isConnected && address) {
          handleConnected(address);
        } else if (state.connected) {
          handleDisconnected();
        }
      });
    }

    // Already connected on load?
    if (modal.getIsConnected?.() && modal.getAddress?.()) {
      handleConnected(modal.getAddress());
    }

    updateMicro();
    setButton('Claim $500');
  } catch (e) {
    showFatal('AppKit initialization failed: ' + (e.message || e));
  }
}

// ═══════════════════════════════════════════════════════════════
// 5. WAIT FOR MODAL TO BE READY, THEN OPEN
// ═══════════════════════════════════════════════════════════════
async function waitUntilModalReady(timeoutMs = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (!modal) return false;

    // Some AppKit versions expose `initialized` in getState()
    let s = null;
    try { s = modal.getState?.(); } catch (_) {}
    if (s && s.initialized === true) return true;

    // Fallback: if open() works and open state flips, it's ready
    if (typeof modal.open === 'function' && typeof modal.getState === 'function') {
      try {
        modal.open({ view: 'Connect' });
        await sleep(250);
        const st = modal.getState();
        if (st && st.open === true) return true;
      } catch (_) {
        try { modal.open(); } catch (_) {}
      }
    }

    await sleep(200);
  }
  return false;
}

async function openModalSafely() {
  if (!modal || typeof modal.open !== 'function') {
    showFatal('AppKit modal is not initialized.');
    return;
  }

  // Wait for background initialize() so the modal's view chunks load correctly
  const ready = await waitUntilModalReady();
  if (!ready) {
    // Last attempt — call open() anyway
    try { modal.open({ view: 'Connect' }); } catch (_) {}
    await sleep(400);
    const st = modal.getState?.();
    if (!st || st.open !== true) {
      showFatal('Modal did not open. Check console for "Invalid App Configuration".');
    }
  }
}

// ═══════════════════════════════════════════════════════════════
// 6. UI HELPERS
// ═══════════════════════════════════════════════════════════════
function shortAddr(a) {
  if (!a) return '';
  return a.slice(0, 6) + '…' + a.slice(-4);
}

function errorMessage(e) {
  if (!e) return 'Something went wrong.';
  if (e.code === 4001 || e.code === 'ACTION_REJECTED' || e.code === 'UNSUPPORTED_OPERATION') {
    return 'Request rejected in wallet.';
  }
  const msg = e.shortMessage || e.message || 'Something went wrong.';
  return msg.split('(')[0].trim();
}

function setButton(label, opts = {}) {
  if (!claimBtn) return;
  claimBtn.disabled = !!opts.disabled;
  claimBtn.innerHTML = opts.spinner
    ? `<span class="spinner"></span><span>${label}</span>`
    : `<span>${label}</span>`;
}

function setStatus(kind, message, hash) {
  if (!statusEl) return;
  if (!message) {
    statusEl.hidden = true;
    return;
  }
  statusEl.hidden = false;
  statusEl.className = 'status ' + kind;
  statusMsg.textContent = message;

  if (hash && !DEMO && statusLink) {
    statusLink.href = CONFIG.explorer + '/tx/' + hash;
    statusLink.hidden = false;
  } else if (statusLink) {
    statusLink.hidden = true;
  }
}

function renderPill() {
  if (!walletPill) return;
  if (!state.address) {
    walletPill.hidden = true;
    return;
  }
  walletPill.hidden = false;
  if (pillAddr) pillAddr.textContent = shortAddr(state.address);
}

function updateMicro() {
  if (!microText) return;
  if (state.modalError) return;
  if (!state.address) {
    microText.textContent = 'Connect a wallet to verify eligibility. One claim per wallet.';
  } else if (DEMO) {
    microText.textContent = `Preview mode · ${shortAddr(state.address)} connected.`;
  } else {
    microText.textContent = `Wallet ${shortAddr(state.address)} connected · one claim per wallet.`;
  }
}

// ═══════════════════════════════════════════════════════════════
// 7. CONTRACT
// ═══════════════════════════════════════════════════════════════
async function getWalletProvider(retries = 20) {
  for (let i = 0; i < retries; i++) {
    try {
      const wp = modal.getWalletProvider?.();
      if (wp) return wp;
    } catch (_) {}
    await sleep(250);
  }
  throw new Error('Wallet provider not ready. Try reconnecting.');
}

async function getSigner() {
  const walletProvider = await getWalletProvider();
  const ethersProvider = new BrowserProvider(walletProvider);
  return ethersProvider.getSigner();
}

async function alreadyClaimed(address) {
  if (DEMO) return false;
  try {
    const provider = new JsonRpcProvider(CONFIG.rpc);
    const contract = new Contract(CONFIG.contract, CONFIG.abi, provider);
    return await contract.hasClaimed(address);
  } catch (e) {
    console.warn('alreadyClaimed check failed:', e);
    return false;
  }
}

async function runClaim() {
  if (DEMO) {
    await sleep(1200);
    const hash = '0x' + Math.random().toString(16).slice(2).padEnd(64, '0');
    setStatus('pending', 'Transaction submitted · waiting for confirmation…', hash);
    await sleep(1800);
    return hash;
  }

  const signer = await getSigner();
  const contract = new Contract(CONFIG.contract, CONFIG.abi, signer);
  const tx = await contract.claim();
  setStatus('pending', 'Transaction submitted · waiting for confirmation…', tx.hash);
  await tx.wait();
  return tx.hash;
}

// ═══════════════════════════════════════════════════════════════
// 8. CLAIM FLOW
// ═══════════════════════════════════════════════════════════════
async function claim() {
  if (state.claiming || state.claimed) return;

  state.claiming = true;
  setButton('Confirming…', { spinner: true, disabled: true });
  setStatus('pending', 'Confirm the transaction in your wallet…');

  try {
    const hash = await runClaim();
    state.claimed = true;
    setButton('Claimed ✓', { disabled: true });
    setStatus('success', 'Claim confirmed · $500 discount unlocked', hash);
  } catch (e) {
    setButton('Claim $500');
    setStatus('error', errorMessage(e));
  } finally {
    state.claiming = false;
  }
}

// ═══════════════════════════════════════════════════════════════
// 9. CONNECT / DISCONNECT
// ═══════════════════════════════════════════════════════════════
async function handleConnected(address) {
  if (state.connected && state.address === address) return;

  state.connected = true;
  state.address = address;
  state.claimed = false;

  renderPill();
  updateMicro();

  const already = await alreadyClaimed(address);
  if (already) {
    state.claimed = true;
    setButton('Claimed ✓', { disabled: true });
    setStatus('success', 'This wallet has already claimed the $500 discount.');
    return;
  }

  claim();
}

function handleDisconnected() {
  state.address = null;
  state.connected = false;
  state.claimed = false;
  state.claiming = false;

  renderPill();
  updateMicro();
  setButton('Claim $500');
  setStatus(null, '');
}

async function disconnect() {
  try {
    await modal.disconnect();
  } catch (_) {}
  handleDisconnected();
}

// ═══════════════════════════════════════════════════════════════
// 10. BUTTON EVENTS
// ═══════════════════════════════════════════════════════════════
function addRipple(e) {
  if (!claimBtn) return;
  const rect = claimBtn.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height);
  const span = document.createElement('span');
  span.className = 'ripple';
  span.style.width = span.style.height = size + 'px';
  span.style.left = (e.clientX - rect.left - size / 2) + 'px';
  span.style.top = (e.clientY - rect.top - size / 2) + 'px';
  claimBtn.appendChild(span);
  setTimeout(() => span.remove(), 650);
}

if (claimBtn) {
  claimBtn.addEventListener('click', async (e) => {
    if (claimBtn.disabled) return;
    addRipple(e);

    if (!state.connected) {
      await openModalSafely();
      return;
    }
    claim();
  });

  claimBtn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const r = claimBtn.getBoundingClientRect();
      addRipple({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
    }
  });
}

if (walletPill) {
  walletPill.addEventListener('click', disconnect);
}

// ═══════════════════════════════════════════════════════════════
// 11. GO
// ═══════════════════════════════════════════════════════════════
init();