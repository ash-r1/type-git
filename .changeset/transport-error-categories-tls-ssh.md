---
'type-git': patch
---

Classify more transport failures from the messages Git and its transports print.

- A repository that an ssh server reports as missing (GitHub `ERROR: Repository not found.`, GitLab `The project you were looking for could not be found…`, Bitbucket `conq: repository does not exist.`) is no longer `network`, so it is not reported as retryable. Git prints `Could not read from remote repository` after these messages, which used to make them `network`.
- GitHub's ssh refusal `ERROR: Permission to <repo> denied to <user>.` is `auth`.
- TLS connections closed or reset by the peer are `network`: `SSL_ERROR_SYSCALL` (OpenSSL, LibreSSL), `unexpected eof while reading` (OpenSSL 3), `The TLS connection was non-properly terminated` (GnuTLS) and `schannel: failed to receive handshake` (Windows). Certificate problems and other TLS errors stay `unknown`.
- HTTP/2 streams the server closed or reset (`HTTP/2 stream <n> was not closed cleanly`, `HTTP/2 stream <n> reset by …`, `Error in the HTTP2 framing layer`) are `network`.
- HTTP 408 and 429 are `network`, like 502, 503 and 504.
