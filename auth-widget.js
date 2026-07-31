// auth-widget.js
// Handles: mobile nav toggle, the login/signup modal (email + phone),
// friendly error messages, and the "complete your profile" username step.
// Broadcasts auth state via a 'finac-auth' custom event for page scripts to react to.
// Import this on every page — it needs the modal markup + #navAuthBtn in the HTML.

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithPhoneNumber,
  RecaptchaVerifier,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc, getDoc, setDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  ref, uploadBytes, getDownloadURL
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";
import { auth, db, storage, googleProvider } from "./firebase-init.js";

// --- Mobile nav toggle (safe no-op if not present on a page) ---
const menuToggle = document.getElementById('menuToggle');
const navLinks = document.getElementById('navLinks');
if (menuToggle && navLinks) {
  menuToggle.addEventListener('click', () => navLinks.classList.toggle('open'));
  navLinks.querySelectorAll('a').forEach(a => {
    a.addEventListener('click', () => navLinks.classList.remove('open'));
  });
}

// --- Friendly Firebase error messages ---
const ERROR_MESSAGES = {
  'auth/wrong-password': 'Incorrect password. Try again.',
  'auth/user-not-found': 'No account found with that email.',
  'auth/invalid-credential': 'Email or password is incorrect.',
  'auth/email-already-in-use': 'That email is already registered — try signing in instead.',
  'auth/account-exists-with-different-credential': 'This email already uses another sign-in method. Log in with that method first.',
  'auth/weak-password': 'Password should be at least 6 characters.',
  'auth/invalid-email': 'That email address looks invalid.',
  'auth/too-many-requests': 'Too many attempts. Please wait a moment and try again.',
  'auth/invalid-verification-code': 'That code is incorrect. Double-check and try again.',
  'auth/code-expired': 'That code expired — request a new one.',
  'auth/invalid-phone-number': 'That phone number looks invalid. Include the country code, e.g. +91XXXXXXXXXX.',
  'auth/missing-phone-number': 'Enter a phone number first.',
  'auth/popup-closed-by-user': 'Sign-in window was closed before finishing.',
  'auth/network-request-failed': 'Network error — check your connection and try again.',
  'auth/user-disabled': 'This account has been disabled.',
};
function friendlyError(err){
  const code = err && err.code;
  if (code && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
  if (err && err.message) return err.message.replace('Firebase: ', '').replace(/\s*\(auth\/[a-z0-9-]+\)\.?/i, '').trim();
  return 'Something went wrong. Please try again.';
}

// --- Modal refs (sign in / sign up) ---
const modalOverlay = document.getElementById('modalOverlay');
const modalClose = document.getElementById('modalClose');
const modalTitle = document.getElementById('modalTitle');
const modalSub = document.getElementById('modalSub');
const authError = document.getElementById('authError');
const navAuthBtn = document.getElementById('navAuthBtn');

const tabEmail = document.getElementById('tabEmail');
const tabPhone = document.getElementById('tabPhone');
const authForm = document.getElementById('authForm');
const authSubmitBtn = document.getElementById('authSubmitBtn');
const googleBtn = document.getElementById('googleBtn');
const modalDivider = document.getElementById('modalDivider');
const toggleModeBtn = document.getElementById('toggleModeBtn');
const toggleText = document.getElementById('toggleText');
const modalToggleRow = document.getElementById('modalToggleRow');

const phoneForm = document.getElementById('phoneForm');
const phoneNumberInput = document.getElementById('phoneNumber');
const sendCodeBtn = document.getElementById('sendCodeBtn');
const otpSection = document.getElementById('otpSection');
const otpBoxes = Array.from(document.querySelectorAll('.otp-box'));
const verifyCodeBtn = document.getElementById('verifyCodeBtn');

function getOtpValue(){
  return otpBoxes.map(b => b.value).join('');
}
function clearOtpBoxes(){
  otpBoxes.forEach(b => { b.value = ''; b.classList.remove('filled'); });
}
otpBoxes.forEach((box, i) => {
  box.addEventListener('input', () => {
    box.value = box.value.replace(/\D/g, '').slice(0, 1);
    box.classList.toggle('filled', box.value !== '');
    if(box.value && i < otpBoxes.length - 1){
      otpBoxes[i + 1].focus();
    }
  });
  box.addEventListener('keydown', (e) => {
    if(e.key === 'Backspace' && !box.value && i > 0){
      otpBoxes[i - 1].focus();
    }
  });
  box.addEventListener('paste', (e) => {
    const pasted = (e.clipboardData || window.clipboardData).getData('text').replace(/\D/g, '');
    if(!pasted) return;
    e.preventDefault();
    pasted.slice(0, otpBoxes.length).split('').forEach((digit, idx) => {
      if(otpBoxes[idx]){
        otpBoxes[idx].value = digit;
        otpBoxes[idx].classList.add('filled');
      }
    });
    const next = otpBoxes[Math.min(pasted.length, otpBoxes.length - 1)];
    if(next) next.focus();
  });
});
const phoneStepHint = document.getElementById('phoneStepHint');

let mode = 'signin';
let method = 'email';
let confirmationResult = null;
let recaptchaVerifier = null;
let authModalSession = 0;

export function openAuthModal(){
  modalOverlay.classList.add('open');
  authError.classList.remove('show');
}
function closeModal(){
  authModalSession += 1;
  modalOverlay.classList.remove('open');
  authForm.reset();
  phoneForm.reset();
  otpSection.style.display = 'none';
  clearOtpBoxes();
  phoneStepHint.textContent = '';
  confirmationResult = null;
  if(recaptchaVerifier){
    recaptchaVerifier.clear();
    recaptchaVerifier = null;
  }
}
function setMode(next){
  mode = next;
  authError.classList.remove('show');
  if(mode === 'signin'){
    modalTitle.textContent = 'Log in to Finac';
    modalSub.textContent = 'Welcome back — pick up where you left off.';
    authSubmitBtn.textContent = 'Log In';
    toggleText.textContent = "Don't have an account?";
    toggleModeBtn.textContent = 'Sign Up';
  } else {
    modalTitle.textContent = 'Create your account';
    modalSub.textContent = 'Join the Finac community in a few seconds.';
    authSubmitBtn.textContent = 'Sign Up';
    toggleText.textContent = 'Already have an account?';
    toggleModeBtn.textContent = 'Log In';
  }
}
function setMethod(next){
  method = next;
  authError.classList.remove('show');
  const emailActive = method === 'email';
  tabEmail.classList.toggle('active', emailActive);
  tabPhone.classList.toggle('active', !emailActive);
  authForm.style.display = emailActive ? 'block' : 'none';
  phoneForm.style.display = emailActive ? 'none' : 'block';
  modalDivider.style.display = emailActive ? 'flex' : 'none';
  googleBtn.style.display = emailActive ? 'flex' : 'none';
  modalToggleRow.style.display = emailActive ? 'block' : 'none';
  if(emailActive){
    modalSub.textContent = mode === 'signin' ? 'Welcome back — pick up where you left off.' : 'Join the Finac community in a few seconds.';
  } else {
    modalSub.textContent = 'We\u2019ll text a one-time code. If this number is registered, we\u2019ll log you in.';
  }
}

navAuthBtn.addEventListener('click', () => {
  if(auth.currentUser){ signOut(auth); } else { openAuthModal(); }
});
modalClose.addEventListener('click', closeModal);
modalOverlay.addEventListener('click', (e) => { if(e.target === modalOverlay) closeModal(); });
toggleModeBtn.addEventListener('click', () => setMode(mode === 'signin' ? 'signup' : 'signin'));
tabEmail.addEventListener('click', () => setMethod('email'));
tabPhone.addEventListener('click', () => setMethod('phone'));

// --- Email auth ---
authForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('authEmail').value;
  const password = document.getElementById('authPassword').value;
  authError.classList.remove('show');
  authSubmitBtn.disabled = true;
  try{
    if(mode === 'signin'){
      await signInWithEmailAndPassword(auth, email, password);
    } else {
      await createUserWithEmailAndPassword(auth, email, password);
    }
    closeModal();
  } catch(err){
    if(mode === 'signup' && err.code === 'auth/email-already-in-use'){
      setMode('signin');
      authError.textContent = 'This email already has a Finac account. Enter your password to log in.';
      document.getElementById('authPassword').focus();
    } else {
      authError.textContent = friendlyError(err);
    }
    authError.classList.add('show');
  } finally {
    authSubmitBtn.disabled = false;
  }
});

googleBtn.addEventListener('click', async () => {
  authError.classList.remove('show');
  googleBtn.disabled = true;
  try{
    // Existing Google users are signed in automatically; first-time users complete a profile next.
    await signInWithPopup(auth, googleProvider);
    closeModal();
  } catch(err){
    authError.textContent = friendlyError(err);
    authError.classList.add('show');
  } finally {
    googleBtn.disabled = false;
  }
});

// --- Phone auth (invisible reCAPTCHA) ---
function ensureRecaptcha(){
  if(recaptchaVerifier) return recaptchaVerifier;
  recaptchaVerifier = new RecaptchaVerifier(auth, 'recaptcha-container', { size: 'invisible' });
  return recaptchaVerifier;
}

// Live-format: if someone has typed "91XXXXXXXXXX" (country code, no +), add the + for them
// as soon as it's unambiguous (12 digits starting with 91). Doesn't touch anything else
// while they're still typing, so it never fights their cursor.
phoneNumberInput.addEventListener('input', () => {
  const raw = phoneNumberInput.value;
  if(raw.startsWith('+')) return;
  const digits = raw.replace(/\D/g, '');
  if(digits.length === 12 && digits.startsWith('91')){
    phoneNumberInput.value = '+' + digits;
  }
});

// On blur (or right before sending): if it's a bare 10-digit number, assume +91 —
// most people typing a number here are entering an Indian mobile number without the code.
function autoFormatPhone(){
  const raw = phoneNumberInput.value.trim();
  if(!raw || raw.startsWith('+')) return;
  const digits = raw.replace(/\D/g, '');
  if(digits.length === 10){
    phoneNumberInput.value = '+91' + digits;
  } else if(digits.length === 11 && digits.startsWith('0')){
    // common local format: a leading 0 before the 10-digit number
    phoneNumberInput.value = '+91' + digits.slice(1);
  } else if(digits.length === 12 && digits.startsWith('91')){
    phoneNumberInput.value = '+' + digits;
  }
}
phoneNumberInput.addEventListener('blur', autoFormatPhone);

// Fast local validation — catches obvious mistakes instantly, no network round-trip needed.
function validatePhoneLocal(value){
  const raw = value.trim();
  if(!raw){
    return { valid:false, message: ERROR_MESSAGES['auth/missing-phone-number'] };
  }
  if(!raw.startsWith('+')){
    return { valid:false, message: 'Add a country code, e.g. +91XXXXXXXXXX.' };
  }
  const digits = raw.slice(1);
  if(!digits || !/^\d+$/.test(digits)){
    return { valid:false, message: 'Only digits are allowed after the +.' };
  }
  if(digits.startsWith('91')){
    const national = digits.slice(2);
    if(national.length !== 10){
      return { valid:false, message: `Indian numbers need exactly 10 digits after +91 — yours has ${national.length}.` };
    }
  } else if(digits.length < 8 || digits.length > 15){
    return { valid:false, message: 'That phone number length looks incorrect — double check it.' };
  }
  return { valid:true, value: raw };
}

sendCodeBtn.addEventListener('click', async () => {
  authError.classList.remove('show');
  autoFormatPhone();
  const check = validatePhoneLocal(phoneNumberInput.value);
  if(!check.valid){
    authError.textContent = check.message;
    authError.classList.add('show');
    return;
  }
  const phone = check.value;
  sendCodeBtn.disabled = true;
  sendCodeBtn.textContent = 'Sending…';
  const requestSession = authModalSession;
  try{
    const verifier = ensureRecaptcha();
    const result = await signInWithPhoneNumber(auth, phone, verifier);
    if(requestSession !== authModalSession || !modalOverlay.classList.contains('open')) return;
    confirmationResult = result;
    otpSection.style.display = 'block';
    phoneStepHint.textContent = `Code sent to ${phone}. Enter it to continue or log in.`;
    clearOtpBoxes();
    otpBoxes[0].focus();
  } catch(err){
    authError.textContent = friendlyError(err);
    authError.classList.add('show');
    if(recaptchaVerifier){
      recaptchaVerifier.render().then((widgetId) => {
        if(window.grecaptcha) window.grecaptcha.reset(widgetId);
      });
    }
  } finally {
    sendCodeBtn.disabled = false;
    sendCodeBtn.textContent = 'Send Code';
  }
});

verifyCodeBtn.addEventListener('click', async () => {
  const code = getOtpValue();
  authError.classList.remove('show');
  if(!confirmationResult){
    authError.textContent = 'Request a code first.';
    authError.classList.add('show');
    return;
  }
  if(code.length !== 6){
    authError.textContent = 'Enter all 6 digits of the code.';
    authError.classList.add('show');
    return;
  }
  verifyCodeBtn.disabled = true;
  verifyCodeBtn.textContent = 'Verifying…';
  try{
    await confirmationResult.confirm(code);
    closeModal();
  } catch(err){
    authError.textContent = friendlyError(err);
    authError.classList.add('show');
  } finally {
    verifyCodeBtn.disabled = false;
    verifyCodeBtn.textContent = 'Verify Code';
  }
});

// --- Complete-profile modal (username setup, forced after first sign-in) ---
const profileModalOverlay = document.getElementById('profileModalOverlay');
const profileForm = document.getElementById('profileSetupForm');
const profileFullName = document.getElementById('profileFullName');
const profileUsername = document.getElementById('profileUsername');
const profileUsernameStatus = document.getElementById('profileUsernameStatus');
const profileSetupError = document.getElementById('profileSetupError');
const profileSaveBtn = document.getElementById('profileSaveBtn');
const profilePhotoFile = document.getElementById('profilePhotoFile');
const profileAvatarPreview = document.getElementById('profileAvatarPreview');

function closeProfileSetup(){
  if(!profileModalOverlay) return;
  if(usernameCheckTimer) clearTimeout(usernameCheckTimer);
  profileModalOverlay.classList.remove('open');
  profileSetupError.classList.remove('show');
  profileForm.reset();
  profileUsernameStatus.textContent = '';
  profileUsernameStatus.className = 'username-status';
  if(profileAvatarPreview) profileAvatarPreview.innerHTML = '?';
}

if(profileModalOverlay){
  const profileClose = document.createElement('button');
  profileClose.type = 'button';
  profileClose.className = 'modal-close';
  profileClose.setAttribute('aria-label', 'Close profile setup');
  profileClose.innerHTML = '&times;';
  profileModalOverlay.querySelector('.modal-box').appendChild(profileClose);
  profileClose.addEventListener('click', closeProfileSetup);
  profileModalOverlay.addEventListener('click', (event) => {
    if(event.target === profileModalOverlay) closeProfileSetup();
  });
}

document.addEventListener('keydown', (event) => {
  if(event.key !== 'Escape') return;
  if(modalOverlay.classList.contains('open')) closeModal();
  else if(profileModalOverlay && profileModalOverlay.classList.contains('open')) closeProfileSetup();
});

if (profilePhotoFile) {
  profilePhotoFile.addEventListener('change', () => {
    const file = profilePhotoFile.files[0];
    if(file){
      profileAvatarPreview.innerHTML = `<img src="${URL.createObjectURL(file)}" alt="" />`;
    } else {
      profileAvatarPreview.textContent = '?';
    }
  });
}

let usernameCheckTimer = null;
let usernameAvailable = false;

function normalizeUsername(raw){
  return raw.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
}

if (profileUsername) {
  profileUsername.addEventListener('input', () => {
    const clean = normalizeUsername(profileUsername.value);
    usernameAvailable = false;
    profileUsernameStatus.textContent = '';
    profileUsernameStatus.className = 'username-status';
    if(usernameCheckTimer) clearTimeout(usernameCheckTimer);
    if(clean.length < 3){
      if(profileUsername.value) {
        profileUsernameStatus.textContent = 'At least 3 characters (letters, numbers, _).';
        profileUsernameStatus.classList.add('bad');
      }
      return;
    }
    profileUsernameStatus.textContent = 'Checking availability…';
    usernameCheckTimer = setTimeout(async () => {
      try{
        const snap = await getDoc(doc(db, 'usernames', clean));
        if(snap.exists()){
          profileUsernameStatus.textContent = 'Username already taken.';
          profileUsernameStatus.className = 'username-status bad';
          usernameAvailable = false;
        } else {
          profileUsernameStatus.textContent = 'Username available.';
          profileUsernameStatus.className = 'username-status good';
          usernameAvailable = true;
        }
      } catch(err){
        profileUsernameStatus.textContent = 'Could not check availability.';
        profileUsernameStatus.className = 'username-status bad';
      }
    }, 450);
  });

  profileForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    profileSetupError.classList.remove('show');
    const fullName = profileFullName.value.trim();
    const clean = normalizeUsername(profileUsername.value);
    if(!fullName || clean.length < 3){
      profileSetupError.textContent = 'Fill in your name and a valid username.';
      profileSetupError.classList.add('show');
      return;
    }
    if(!usernameAvailable){
      profileSetupError.textContent = 'Pick an available username first.';
      profileSetupError.classList.add('show');
      return;
    }
    profileSaveBtn.disabled = true;
    profileSaveBtn.textContent = 'Saving…';
    try{
      const user = auth.currentUser;
      const takenCheck = await getDoc(doc(db, 'usernames', clean));
      if(takenCheck.exists()){
        profileSetupError.textContent = 'That username was just taken — try another.';
        profileSetupError.classList.add('show');
        return;
      }

      let photoURL = user.photoURL || null;
      const file = profilePhotoFile && profilePhotoFile.files[0];
      if(file){
        profileSaveBtn.textContent = 'Uploading photo…';
        const fileRef = ref(storage, `profile-pictures/${user.uid}`);
        await uploadBytes(fileRef, file);
        photoURL = await getDownloadURL(fileRef);
        profileSaveBtn.textContent = 'Saving…';
      }

      await setDoc(doc(db, 'usernames', clean), { uid: user.uid });
      await setDoc(doc(db, 'users', user.uid), {
        fullName,
        username: clean,
        email: user.email || null,
        phoneNumber: user.phoneNumber || null,
        photoURL,
        totalSavings: 0,
        totalExpenses: 0,
        communityPosts: 0,
        badges: [],
        streak: 0,
        createdAt: serverTimestamp()
      });
      closeProfileSetup();
    } catch(err){
      profileSetupError.textContent = friendlyError(err);
      profileSetupError.classList.add('show');
    } finally {
      profileSaveBtn.disabled = false;
      profileSaveBtn.textContent = 'Save & Continue';
    }
  });
}

// --- Auth state → check profile, broadcast to page scripts ---
onAuthStateChanged(auth, async (user) => {
  if(user){
    const label = user.email ? user.email.split('@')[0] : (user.phoneNumber || 'Account');
    navAuthBtn.textContent = `Log Out (${label})`;

    try{
      const userDoc = await getDoc(doc(db, 'users', user.uid));
      if(!userDoc.exists() && profileModalOverlay){
        profileFullName.value = '';
        profileUsername.value = '';
        profileUsernameStatus.textContent = '';
        if(profilePhotoFile) profilePhotoFile.value = '';
        if(profileAvatarPreview) profileAvatarPreview.innerHTML = '?';
        profileModalOverlay.classList.add('open');
      }
    } catch(err){
      console.error('Profile check failed:', err.message);
    }
  } else {
    navAuthBtn.textContent = 'Join Finac';
  }
  window.dispatchEvent(new CustomEvent('finac-auth', { detail: { user } }));
});
