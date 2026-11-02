import { randomUUID } from "expo-crypto";

// Hermes has no `crypto.randomUUID`; shared web code (brainstorm task ids) uses it.
const target = globalThis as { crypto?: { randomUUID?: () => string } };
target.crypto ??= {};
target.crypto.randomUUID ??= randomUUID;

export const uuid = randomUUID;
