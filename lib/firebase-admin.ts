import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../firebase-applet-config.json';

export function getFirebaseAdminApp() {
  return getApps().length > 0
    ? getApp()
    : initializeApp({
        projectId: firebaseConfig.projectId,
      });
}

export function getFirebaseAdminAuth() {
  return getAuth(getFirebaseAdminApp());
}
