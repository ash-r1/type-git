---
'type-git': patch
---

Classify more transport failures from the messages Git and its transports print.

- A repository that an ssh server reports as missing (GitHub `ERROR: Repository not found.`, GitLab `The project you were looking for could not be found…`, Bitbucket `conq: repository does not exist.`) is no longer `network`, so it is not reported as retryable. Git prints `Could not read from remote repository` after these messages, which used to make them `network`.
- GitHub's ssh refusal `ERROR: Permission to <repo> denied to <user>.` is `auth`.
- TLS connections closed or reset by the peer are `network`: `SSL_ERROR_SYSCALL` (OpenSSL, LibreSSL), `unexpected eof while reading` (OpenSSL 3), GnuTLS (`The TLS connection was non-properly terminated`, `GnuTLS recv error (-9)` / `(-54)`, `Error in the pull/push function`) and Windows Schannel (`failed to receive handshake`, `server closed abruptly`, `failed to read data from server`, `failed to send initial handshake data`). These can also persist, for example behind a TLS-intercepting firewall, so retry a bounded number of times. Certificate problems and other TLS errors stay `unknown`.
- HTTP/2 streams the server closed or reset (`HTTP/2 stream <n> was not closed cleanly`, `HTTP/2 stream <n> reset by …`, `… was closed cleanly, but before getting all response header fields`, `Error in the HTTP2 framing layer`) are `network`.
- HTTP 408 and 429 are `network`, like 502, 503 and 504. A server that answers 429 expects the client to wait, so retry with a backoff.
