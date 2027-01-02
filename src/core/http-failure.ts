/**
 * Recognition of Git's HTTP(S) transport failures, for `GitError.isCertificateProblem()` and
 * `GitError.isRemoteRepositoryNotFound()`. Only the lines remote-curl.c prints itself count: a
 * server's own text (show_http_message) comes before them prefixed with `remote: `, so it cannot
 * imitate them. ssh and git-lfs transports are not covered.
 */

// remote-curl.c discover_refs(): `die(_("unable to access '%s': %s"), url, curl_errorstr)`.
const UNABLE_TO_ACCESS = /^fatal: unable to access '.*': (.*)$/;
// The same with http.pinnedPubkey set, when the server's key does not match (Git 2.29 and later;
// earlier releases print curl's `SSL: public key does not match pinned public key` as the reason).
const PINNED_PUBKEY = /^fatal: unable to access '.*' with http\.pinnedPubkey configuration: /;
// curl's words for a server certificate it could not verify, by TLS backend: OpenSSL and Secure
// Transport (`SSL certificate problem: self-signed certificate`, `... unable to get local issuer
// certificate`, `... certificate has expired`; later curl with OpenSSL also says `SSL certificate
// OpenSSL verify result: self-signed certificate (18)`), a host name the certificate does not name (OpenSSL
// `SSL: no alternative certificate subject name matches target host name '<host>'` and
// `SSL: certificate subject name '<name>' does not match target host name '<host>'`, GnuTLS
// `SSL: certificate subject name (<name>) does not match target hostname '<host>'`), GnuTLS
// (`server certificate verification failed. CAfile: ...`, then in later curl
// `SSL certificate verification failed: <cause>. (CAfile: ...)`, `server certificate expiration
// date has passed.`, `server certificate not activated yet.`) and Schannel (`schannel: ...
// SEC_E_UNTRUSTED_ROOT ...`, `schannel: CertGetCertificateChain trust error CERT_TRUST_...`,
// `schannel: ... CERT_E_...`), and a key that http.pinnedPubkey does not name. A client certificate
// curl could not load is not one of them.
const CERTIFICATE_REASON =
  /^(?:SSL certificate problem: |SSL: public key does not match pinned public key|SSL: no alternative certificate subject name matches |SSL: certificate subject name .* does not match target host ?name |server certificate verification failed\.|SSL certificate verification failed: |SSL certificate OpenSSL verify result: |server certificate expiration date has passed\.|server certificate not activated yet\.|schannel: .*\b(?:SEC_E_UNTRUSTED_ROOT|SEC_E_CERT_EXPIRED|SEC_E_WRONG_PRINCIPAL|CERT_E_\w+|CERT_TRUST_\w+))/;
// remote-curl.c discover_refs(), for HTTP 404 on `info/refs`: `die(_("repository '%s' not
// found"), url)`.
const REPOSITORY_NOT_FOUND = /^fatal: repository '.*' not found$/;
// http.c handle_curl_result() keeps curl's words for a proxy's 407 (Proxy Authentication Required):
// for an http:// URL the proxy's answer is the answer (`The requested URL returned error: 407`);
// for https:// it is the proxy's answer to CONNECT (`CONNECT tunnel failed, response 407` from
// curl 7.87, `Received HTTP code 407 from proxy after CONNECT` before).
const PROXY_AUTHENTICATION_REASON =
  /^(?:The requested URL returned error: 407\b|CONNECT tunnel failed, response 407\b|Received HTTP code 407 from proxy after CONNECT\b)/;
// The same reasons after the first request (remote-curl.c rpc_service()).
const RPC_FAILED = /^error: RPC failed; (?:HTTP \d+ )?curl \d+ (.*)$/;

// Git prints a server's text (the body of an HTTP error answer) on `remote: ` lines, one for each
// line feed of the text (remote-curl.c show_http_message()), so a carriage return inside that
// text does not start a line of Git's. Git's own `fatal:` lines read here start after a line
// feed; only `error: RPC failed` can also follow a progress line that ended in a carriage return.
function lines(stderr: string): string[] {
  return stderr.split('\n').map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line));
}

function gitLines(stderr: string): string[] {
  return lines(stderr).filter((line) => line.startsWith('fatal: '));
}

// Git's line after it printed a server's text: that text can hold anything after a carriage return.
const AFTER_SERVER_TEXT =
  /^fatal: (?:unable to access '|repository '.*' not found$|Authentication failed for ')/;

/** Whether Git's HTTPS transport could not verify the server's certificate. */
export function hasCertificateProblem(stderr: string): boolean {
  return gitLines(stderr).some((line) => {
    if (PINNED_PUBKEY.test(line)) {
      return true;
    }
    const reason = UNABLE_TO_ACCESS.exec(line)?.[1];
    return reason !== undefined && CERTIFICATE_REASON.test(reason);
  });
}

/** Whether Git's HTTP(S) transport found no repository at the URL (HTTP 404). */
export function hasRemoteRepositoryNotFound(stderr: string): boolean {
  return gitLines(stderr).some((line) => REPOSITORY_NOT_FOUND.test(line));
}

/** Whether an HTTP proxy asked for credentials Git did not have or that it refused (HTTP 407). */
export function hasProxyAuthenticationRequired(stderr: string): boolean {
  const own = lines(stderr);
  const proxyReason = (line: string): boolean => {
    const reason = UNABLE_TO_ACCESS.exec(line)?.[1] ?? RPC_FAILED.exec(line)?.[1];
    return reason !== undefined && PROXY_AUTHENTICATION_REASON.test(reason);
  };
  if (own.some(proxyReason)) {
    return true;
  }
  // `error: RPC failed` after a progress line ended by a carriage return, unless Git printed a
  // server's text, which could hold such a line after a carriage return of its own.
  return (
    !own.some((line) => AFTER_SERVER_TEXT.test(line)) &&
    own.some((line) =>
      line
        .split('\r')
        .slice(1)
        .some((part) => RPC_FAILED.test(part) && proxyReason(part)),
    )
  );
}
