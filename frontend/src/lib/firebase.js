import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";

const mode = process.env.REACT_APP_USE_FIREBASE_EMULATOR ?? "true";
if (!["true", "false"].includes(mode)) throw new Error("Firebase接続モードの設定が不正です");
const useEmulator = mode === "true";
const projectId = process.env.REACT_APP_FIREBASE_PROJECT_ID || (useEmulator ? "demo-study-progress" : "");

const firebaseConfig = useEmulator ? {
  apiKey: "demo-api-key",
  authDomain: `${projectId}.firebaseapp.com`,
  projectId,
  storageBucket: `${projectId}.appspot.com`,
  messagingSenderId: "000000000000",
  appId: "1:000000000000:web:demo",
} : {
  apiKey: process.env.REACT_APP_FIREBASE_API_KEY,
  authDomain: process.env.REACT_APP_FIREBASE_AUTH_DOMAIN,
  projectId,
  storageBucket: process.env.REACT_APP_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.REACT_APP_FIREBASE_APP_ID,
};

if (useEmulator && !projectId.startsWith("demo-")) {
  throw new Error("Emulatorにはdemo-で始まる専用プロジェクトIDを使用してください");
}
if (!useEmulator && (projectId.startsWith("demo-") ||
    Object.values(firebaseConfig).some((value) => !value || /^(demo|000000)/u.test(value)))) {
  throw new Error("Cloud接続には専用Firebaseプロジェクトの設定がすべて必要です");
}

function emulatorAddress(value, fallback) {
  const address = value || fallback;
  const match = /^(localhost|127\.0\.0\.1):(\d+)$/u.exec(address);
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 65535) {
    throw new Error("Emulatorの接続先はlocalhostまたは127.0.0.1と有効なポートで指定してください");
  }
  return { address, host: match[1], port: Number(match[2]) };
}

// Validate all settings before either SDK can make a request.
const authEndpoint = useEmulator ? emulatorAddress(process.env.REACT_APP_FIREBASE_AUTH_EMULATOR_HOST, "127.0.0.1:9199") : null;
const firestoreEndpoint = useEmulator ? emulatorAddress(process.env.REACT_APP_FIRESTORE_EMULATOR_HOST, "127.0.0.1:8180") : null;
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const firebaseMode = useEmulator ? "emulator" : "cloud";

if (useEmulator) {
  connectAuthEmulator(auth, `http://${authEndpoint.address}`, { disableWarnings: true });
  connectFirestoreEmulator(db, firestoreEndpoint.host, firestoreEndpoint.port);
}
