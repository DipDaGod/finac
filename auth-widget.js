// auth-widget.js
// Handles: mobile nav toggle, the login/signup modal, and broadcasting auth
// state to the rest of the page via a 'finac-auth' custom event.
// Import this on every page (it needs the modal markup + #navAuthBtn to exist in the HTML).

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { auth, googleProvider } from "./firebase-init.js";

// --- Mobile nav toggle (safe no-op if not present on a page) ---
const menuToggle = document.getElementById('menuToggle');
const navLinks = document.getElementById('navLinks');
if (menuToggle && navLinks) {
  menuToggle.addEventListener('click', () => navLinks.classList.toggle('open'));
  navLinks.querySelectorAll('a').forEach(a => {
    a.addEventListener('click', () => navLinks.classList.remove('open'));
  });
}

// --- Modal refs ---
const modalOverlay = document.getElementById('modalOverlay');
const modalClose = document.getElementById('modalClose');
const modalTitle = document.getElementById('modalTitle');
const modalSub = document.getElementById('modalSub');
const authForm = document.getElementById('authForm');
const authSubmitBtn = document.getElementById('authSubmitBtn');
const authError = document.getElementById('authError');
const googleBtn = document.getElementById('googleBtn');
const toggleModeBtn = document.getElementById('toggleModeBtn');
const toggleText = document.getElementById('toggleText');
const navAuthBtn = document.getElementById('navAuthBtn');

let mode = 'signin';

export function openAuthModal(){
  modalOverlay.classList.add('open');
  authError.classList.remove('show');
}
function closeModal(){
  modalOverlay.classList.remove('open');
  authForm.reset();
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

navAuthBtn.addEventListener('click', () => {
  if(auth.currentUser){ signOut(auth); } else { openAuthModal(); }
});
modalClose.addEventListener('click', closeModal);
modalOverlay.addEventListener('click', (e) => { if(e.target === modalOverlay) closeModal(); });
toggleModeBtn.addEventListener('click', () => setMode(mode === 'signin' ? 'signup' : 'signin'));

authForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('authEmail').value;
  const password = document.getElementById('authPassword').value;
  authError.classList.remove('show');
  try{
    if(mode === 'signin'){
      await signInWithEmailAndPassword(auth, email, password);
    } else {
      await createUserWithEmailAndPassword(auth, email, password);
    }
    closeModal();
  } catch(err){
    authError.textContent = err.message.replace('Firebase: ', '');
    authError.classList.add('show');
  }
});

googleBtn.addEventListener('click', async () => {
  try{
    await signInWithPopup(auth, googleProvider);
    closeModal();
  } catch(err){
    authError.textContent = err.message.replace('Firebase: ', '');
    authError.classList.add('show');
  }
});

onAuthStateChanged(auth, (user) => {
  if(user){
    const label = user.email ? user.email.split('@')[0] : 'Account';
    navAuthBtn.textContent = `Sign Out (${label})`;
  } else {
    navAuthBtn.textContent = 'Join Finac';
  }
  // Let page-specific scripts (blog.js, community.js, home.js) react to auth state
  window.dispatchEvent(new CustomEvent('finac-auth', { detail: { user } }));
});
