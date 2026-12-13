// Shared Supabase authentication helpers.
// All page-level authentication behavior goes through this module.

import { supabase } from "./supabase.js";

const LOGIN_URL = "index.html";
const APP_URL = "employees.html";

let redirecting = false;

export function signIn(email, password) {
  return supabase.auth.signInWithPassword({ email, password });
}

export function signOut() {
  return supabase.auth.signOut();
}

export async function getSession() {
  const { data, error } = await supabase.auth.getSession();

  if (error) {
    return null;
  }

  return data.session;
}

export function onAuthStateChange(callback) {
  const { data } = supabase.auth.onAuthStateChange(callback);
  return data.subscription;
}

export function redirectToLogin() {
  if (redirecting) {
    return;
  }

  redirecting = true;
  window.location.replace(LOGIN_URL);
}

export function redirectToApp() {
  if (redirecting) {
    return;
  }

  redirecting = true;
  window.location.replace(APP_URL);
}

export async function redirectIfAuthenticated() {
  const session = await getSession();

  if (session) {
    redirectToApp();
  }
}

export async function requireSession() {
  const session = await getSession();

  if (!session) {
    redirectToLogin();
    return null;
  }

  return session;
}

export function watchForSignOut() {
  return onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT" || !session) {
      redirectToLogin();
    }
  });
}
