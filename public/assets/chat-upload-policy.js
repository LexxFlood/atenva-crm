// Base64 plus JSON must fit within the hosting request-body limit.
// These limits apply to sending files, not to incoming streaming playback.
export const MAX_CHAT_UPLOAD_BYTES=3*1024*1024;
export const MAX_CHAT_UPLOAD_BASE64=Math.ceil(MAX_CHAT_UPLOAD_BYTES/3)*4;
export const MAX_CHAT_UPLOAD_REQUEST_BYTES=4_400_000;
export const CHAT_UPLOAD_LIMIT_LABEL='3 MB';
