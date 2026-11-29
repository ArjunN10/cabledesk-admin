import { authenticator } from 'otplib';
import QRCode from 'qrcode';
import crypto from 'crypto';
import { hashToken } from './crypto.js';

export function generateTotpSecret(): string {
  return authenticator.generateSecret();
}

export function generateTotpUri(secret: string, email: string, issuer: string = 'CableDesk CRM'): string {
  return authenticator.keyuri(email, issuer, secret);
}

export async function generateTotpQrCode(keyuri: string): Promise<string> {
  return QRCode.toDataURL(keyuri);
}

export function verifyTotpToken(token: string, secret: string): boolean {
  return authenticator.verify({ token, secret });
}

export function generateRecoveryCodes(count: number = 8): { rawCodes: string[]; hashedCodes: string[] } {
  const rawCodes: string[] = [];
  const hashedCodes: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(5).toString('hex').toUpperCase(); // 10 chars
    rawCodes.push(raw);
    hashedCodes.push(hashToken(raw));
  }
  return { rawCodes, hashedCodes };
}

