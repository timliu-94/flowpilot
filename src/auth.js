const SESSION_KEY = 'flowpilot-session';
const accountKey = username => `flowpilot-login:${username}`;
const validUsername = username => /^[a-z0-9][a-z0-9_-]{2,31}$/.test(username);
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');

const builtInAccounts = {
  demo: {
    databaseName: 'flowpilot_demo',
    demo: true,
    salt: '14fb3c2f3a90c9fc3632cd2af5153460',
    digest: 'c67417ea93d86faf432b12ed9ebf57ae6700af68e096cf4e7fabb37ee86df349',
  },
  user: {
    databaseName: 'flowpilot_user',
    salt: '4d7707674b34d5dda02ee1dc93b800aa',
    digest: '17e83af303a1dd54900074375d0613f17a6822f700c5ea3e2ed2b5ce9ea64504',
  },
};

function findAccount(username) {
  if (!validUsername(username)) return null;
  if (Object.hasOwn(builtInAccounts, username)) return builtInAccounts[username];
  return JSON.parse(localStorage.getItem(accountKey(username)));
}

async function passwordDigest(password, salt) {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'],
  );
  const bytes = Uint8Array.from(salt.match(/../g), byte => parseInt(byte, 16));
  const digest = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: bytes }, key, 256,
  );
  return hex(new Uint8Array(digest));
}

export function currentAccount() {
  const username = sessionStorage.getItem(SESSION_KEY) || '';
  const account = findAccount(username);
  return account && { username, databaseName: account.databaseName, demo: Boolean(account.demo) };
}

export function signOut() {
  sessionStorage.removeItem(SESSION_KEY);
  location.reload();
}

export function setupSignIn() {
  const form = document.getElementById('login-form');
  const usernameField = document.getElementById('login-username');
  const passwordField = document.getElementById('login-password');
  const status = document.getElementById('login-status');
  const submit = document.getElementById('login-submit');
  const toggle = document.getElementById('login-toggle');
  const demo = document.getElementById('login-demo');
  let registering = false;
  let busy = false;

  function showMode(createAccount) {
    registering = createAccount;
    document.getElementById('login-title').textContent = registering ? 'Create account' : 'Sign in';
    submit.textContent = registering ? 'Create account' : 'Sign in';
    toggle.textContent = registering ? 'Back to sign in' : 'Create an account';
    passwordField.autocomplete = registering ? 'new-password' : 'current-password';
    status.textContent = '';
  }

  toggle.addEventListener('click', () => {
    showMode(!registering);
    passwordField.value = '';
    usernameField.focus();
  });
  demo.addEventListener('click', () => {
    showMode(false);
    usernameField.value = 'demo';
    passwordField.value = 'Demo2026';
    form.requestSubmit();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    const username = usernameField.value.trim().toLowerCase();
    const password = passwordField.value;
    if (!validUsername(username)) {
      status.textContent = 'Use 3–32 letters, numbers, underscores or hyphens. Start with a letter or number.';
      return;
    }
    if (registering && password.length < 8) {
      status.textContent = 'Use at least 8 characters for your password.';
      return;
    }
    busy = true;
    submit.disabled = toggle.disabled = demo.disabled = true;
    status.textContent = '';
    try {
      const account = findAccount(username);
      if (registering) {
        if (account) {
          status.textContent = 'This username is already in use.';
          return;
        }
        const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
        const digest = await passwordDigest(password, salt);
        if (findAccount(username)) {
          status.textContent = 'This username is already in use.';
          return;
        }
        const databaseName = `flowpilot_local_${hex(crypto.getRandomValues(new Uint8Array(16)))}`;
        localStorage.setItem(accountKey(username), JSON.stringify({ databaseName, salt, digest }));
      } else if (!account || await passwordDigest(password, account.salt) !== account.digest) {
        status.textContent = 'Incorrect username or password.';
        return;
      }
      sessionStorage.setItem(SESSION_KEY, username);
      location.reload();
    } catch (error) {
      console.error('Could not access the local account', error);
      status.textContent = 'Could not access the local account. Check that local storage is available and try again.';
    } finally {
      busy = false;
      submit.disabled = toggle.disabled = demo.disabled = false;
    }
  });
  submit.disabled = false;
}
