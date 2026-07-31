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
const otpInput = document.getElementById('otpCode');
const verifyCodeBtn = document.getElementById('verifyCodeBtn');
const phoneStepHint = document.getElementById('phoneStepHint');

let mode = 'signin';
let method = 'email';
let confirmationResult = null;
let recaptchaVerifier = null;

export function openAuthModal(){
  modalOverlay.classList.add('open');
  authError.classList.remove('show');
}
function closeModal(){
  modalOverlay.classList.remove('open');
  authForm.reset();
  phoneForm.reset();
  otpSection.style.display = 'none';
  phoneStepHint.textContent = '';
  confirmationResult = null;
}
function setMode(next){
  mode = next;
  authError.classList.remove('show');
  if(mode === 'signin'){
    modalTitle.textContent = 'Sign in to Finac';
    modalSub.textContent = 'Welcome back — pick up where you left off.';
    authSubmitBtn.textContent = 'Sign In';
    toggleText.textContent = "Don't have an account?";
    toggleModeBtn.textContent = 'Sign Up';
  } else {
    modalTitle.textContent = 'Create your account';
    modalSub.textContent = 'Join the Finac community in a few seconds.';
    authSubmitBtn.textContent = 'Sign Up';
    toggleText.textContent = 'Already have an account?';
    toggleModeBtn.textContent = 'Sign In';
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
    modalSub.textContent = 'We\u2019ll text you a one-time code — no password needed.';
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
    authError.textContent = friendlyError(err);
    authError.classList.add('show');
  } finally {
    authSubmitBtn.disabled = false;
  }
});

googleBtn.addEventListener('click', async () => {
  authError.classList.remove('show');
  try{
    await signInWithPopup(auth, googleProvider);
    closeModal();
  } catch(err){
    authError.textContent = friendlyError(err);
    authError.classList.add('show');
  }
});

// --- Phone auth (invisible reCAPTCHA) ---
function ensureRecaptcha(){
  if(recaptchaVerifier) return recaptchaVerifier;
  recaptchaVerifier = new RecaptchaVerifier(auth, 'recaptcha-container', { size: 'invisible' });
  return recaptchaVerifier;
}

sendCodeBtn.addEventListener('click', async () => {
  const phone = phoneNumberInput.value.trim();
  authError.classList.remove('show');
  if(!phone){
    authError.textContent = ERROR_MESSAGES['auth/missing-phone-number'];
    authError.classList.add('show');
    return;
  }
  sendCodeBtn.disabled = true;
  sendCodeBtn.textContent = 'Sending…';
  try{
    const verifier = ensureRecaptcha();
    confirmationResult = await signInWithPhoneNumber(auth, phone, verifier);
    otpSection.style.display = 'block';
    phoneStepHint.textContent = `Code sent to ${phone}.`;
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
  const code = otpInput.value.trim();
  authError.classList.remove('show');
  if(!confirmationResult){
    authError.textContent = 'Request a code first.';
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
      profileModalOverlay.classList.remove('open');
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
    navAuthBtn.textContent = `Sign Out (${label})`;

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
