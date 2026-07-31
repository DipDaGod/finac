// firebase-init.js
// Shared Firebase setup, imported by every page. Only edit the config below —
// nothing else in this file needs to change.

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

// ⚠️ REPLACE THIS with your own Firebase project config.
// Firebase console → Project Settings → General → Your apps → SDK setup and configuration
const firebaseConfig = {
  apiKey: "AIzaSyAj7SnqREyOVemzQpoyigq0eizOQS-NKkE",
  authDomain: "confluence-b7573.firebaseapp.com",
  projectId: "confluence-b7573",
  storageBucket: "confluence-b7573.firebasestorage.app",
  messagingSenderId: "617110637295",
  appId: "1:617110637295:web:0517b9e205f6fea6fd691a",
  measurementId: "G-QPXP1S0VBZ"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();
