// Codex Swarm ZH · modified by 67-man. See NOTICE and LICENSE.
import type {MemberRecord} from "./contracts.js";
import {SwarmError} from "./errors.js";

// Never report a raw authorization response or provider payload on the public board.
export const AUTH_CODE = "unauthorized";
export const AUTH_NOTICE = "工作线程认证失败，已暂停自动唤醒。保留原线程，待工作端认证恢复后逐个确认接续。";
export function isWorkerAuthFailure(raw: unknown, message = ""): boolean {
  if (typeof raw === "string" && /^(unauthorized|authentication_required|authenticationrequired|invalid_grant|invalid_token|401)$/i.test(raw)) return true;
  if (raw === 401) return true;
  if (raw && typeof raw === "object") {
    const info = raw as Record<string,unknown>;
    if (Object.hasOwn(info,"unauthorized") || Number(info.http_status_code ?? info.httpStatusCode ?? info.status) === 401) return true;
    for (const branch of ["httpConnectionFailed","responseStreamConnectionFailed","responseStreamDisconnected","other","httpError"]) {
      const nested = info[branch] as Record<string,unknown>|undefined;
      if (nested && Number(nested.http_status_code ?? nested.httpStatusCode ?? nested.status) === 401) return true;
    }
  }
  return /\baccess token could not be refreshed\b|\brefresh token (?:has expired|was revoked|has already been used)\b|\b401\s+unauthorized\b|\b(?:HTTP(?:\/\d(?:\.\d)?)?|status(?: code)?)[: =]+401\b|\binvalid_grant\b/i.test(message);
}
export function authException(err:unknown):boolean {
  if (err instanceof SwarmError) {
    if (isWorkerAuthFailure(err.details.rpcCode) || isWorkerAuthFailure(err.details.rpcData)) return true;
    if (err.details.workerAuthBlocked===true) return true;
  }
  return isWorkerAuthFailure(null, err instanceof Error ? err.message : typeof err==="string"?err:"");
}
export const authBlocked = (m:Pick<MemberRecord,"lastErrorCode">|null|undefined) =>
  !!m && isWorkerAuthFailure(m.lastErrorCode);
export function authError():SwarmError {
  return new SwarmError("APP_SERVER_RPC_ERROR", AUTH_NOTICE, {workerAuthBlocked:true});
}
export function authStop() {
  return {runState:"stopped" as const,activeTurnId:null,idleSinceMs:null,lastErrorCode:AUTH_CODE,lastErrorMessage:AUTH_NOTICE};
}
