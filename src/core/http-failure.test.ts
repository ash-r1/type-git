/**
 * The lines `isCertificateProblem()` and `isRemoteRepositoryNotFound()` read. The OpenSSL, pinned
 * key and 404 lines are what Git 2.25 and 2.98 print (src/impl/http-failure-checks.test.ts makes
 * them); the GnuTLS and Schannel reasons are curl's wording for those backends.
 */

import { describe, expect, it } from 'vitest';
import {
  hasCertificateProblem,
  hasProxyAuthenticationRequired,
  hasRemoteRepositoryNotFound,
} from './http-failure.js';

const URL = "'https://example.com/team/repo.git/'";

describe('hasCertificateProblem', () => {
  it.each([
    'SSL certificate problem: self-signed certificate',
    'SSL certificate problem: self signed certificate in certificate chain',
    'SSL certificate problem: unable to get local issuer certificate',
    'SSL certificate problem: certificate has expired',
    'SSL certificate OpenSSL verify result: self-signed certificate (18)',
    "SSL: no alternative certificate subject name matches target host name 'example.com'",
    "SSL: certificate subject name 'other.example' does not match target host name 'example.com'",
    'SSL: public key does not match pinned public key',
    'server certificate verification failed. CAfile: /etc/ssl/certs/ca-certificates.crt CRLfile: none',
    'SSL certificate verification failed: certificate signer not trusted. (CAfile: /etc/ssl/certs/ca-certificates.crt CRLfile: none)',
    "SSL: certificate subject name (type-git test) does not match target hostname 'localhost'",
    'server certificate expiration date has passed.',
    'server certificate not activated yet.',
    'schannel: SEC_E_UNTRUSTED_ROOT (0x80090325) - The certificate chain was issued by an authority that is not trusted.',
    'schannel: CertGetCertificateChain trust error CERT_TRUST_IS_UNTRUSTED_ROOT',
  ])('recognizes %s', (reason) => {
    expect(hasCertificateProblem(`fatal: unable to access ${URL}: ${reason}\n`)).toBe(true);
  });

  it('recognizes a key that http.pinnedPubkey does not name, as Git 2.29 and later say it', () => {
    expect(
      hasCertificateProblem(
        `fatal: unable to access ${URL} with http.pinnedPubkey configuration: SSL: public key does not match pinned public key\n`,
      ),
    ).toBe(true);
  });

  it.each([
    "Failed to connect to example.com port 443 after 0 ms: Couldn't connect to server",
    'Could not resolve host: example.com',
    'OpenSSL SSL_connect: SSL_ERROR_SYSCALL in connection to example.com:443 ',
    'could not load PEM client certificate from client.pem, OpenSSL error error:80000002:system library::No such file or directory, (no key found, wrong pass phrase, or wrong file format?)',
    'The requested URL returned error: 403',
  ])('does not take %s for a certificate problem', (reason) => {
    expect(hasCertificateProblem(`fatal: unable to access ${URL}: ${reason}\n`)).toBe(false);
  });

  it("does not read the server's text or git-lfs's TLS errors", () => {
    expect(
      hasCertificateProblem(
        `remote: fatal: unable to access ${URL}: SSL certificate problem: self-signed certificate\n` +
          'fatal: Could not read from remote repository.\n',
      ),
    ).toBe(false);
    expect(
      hasCertificateProblem(
        'batch response: Post "https://example.com/info/lfs/objects/batch": tls: failed to verify certificate: x509: certificate signed by unknown authority\n',
      ),
    ).toBe(false);
  });
});

describe('hasRemoteRepositoryNotFound', () => {
  it("recognizes Git's line for HTTP 404, also after the server's text", () => {
    expect(hasRemoteRepositoryNotFound(`fatal: repository ${URL} not found\n`)).toBe(true);
    expect(
      hasRemoteRepositoryNotFound(`remote: Not Found\r\nfatal: repository ${URL} not found\r\n`),
    ).toBe(true);
  });

  it('does not read the server text, ssh refusals or local paths', () => {
    expect(hasRemoteRepositoryNotFound(`remote: fatal: repository ${URL} not found\n`)).toBe(false);
    expect(
      hasRemoteRepositoryNotFound(
        'ERROR: Repository not found.\nfatal: Could not read from remote repository.\n',
      ),
    ).toBe(false);
    expect(
      hasRemoteRepositoryNotFound(
        "fatal: '/srv/none.git' does not appear to be a git repository\nfatal: Could not read from remote repository.\n",
      ),
    ).toBe(false);
    expect(
      hasRemoteRepositoryNotFound(
        `fatal: unable to access ${URL}: The requested URL returned error: 404\n`,
      ),
    ).toBe(false);
  });
});

describe('hasProxyAuthenticationRequired', () => {
  it.each([
    // An http:// URL through the proxy, and CONNECT for https:// (curl 7.87 and later, and before).
    'The requested URL returned error: 407',
    'CONNECT tunnel failed, response 407',
    'Received HTTP code 407 from proxy after CONNECT',
  ])('recognizes %s', (reason) => {
    expect(hasProxyAuthenticationRequired(`fatal: unable to access ${URL}: ${reason}\n`)).toBe(
      true,
    );
    expect(hasProxyAuthenticationRequired(`error: RPC failed; HTTP 407 curl 22 ${reason}\n`)).toBe(
      true,
    );
  });

  it("does not read other statuses, the server's text or git-lfs", () => {
    for (const stderr of [
      `fatal: unable to access ${URL}: The requested URL returned error: 401\n`,
      `fatal: unable to access ${URL}: The requested URL returned error: 4070\n`,
      `fatal: unable to access ${URL}: CONNECT tunnel failed, response 403\n`,
      `remote: fatal: unable to access ${URL}: The requested URL returned error: 407\n`,
      `fatal: could not read Username for ${URL}: terminal prompts disabled\n`,
      'batch response: Proxy Authentication Required\n',
    ]) {
      expect(hasProxyAuthenticationRequired(stderr), stderr).toBe(false);
    }
  });
});

describe('a server text that holds a carriage return', () => {
  // Git prints an HTTP error answer's body on `remote: ` lines, one for each line feed of the body
  // (remote-curl.c show_http_message()), so what follows a carriage return there is still the
  // server's.
  const body = (line: string) => `remote: notice\r${line}\n`;

  it('does not make a Git line of its own', () => {
    const last = `fatal: unable to access ${URL}: The requested URL returned error: 500\n`;
    expect(hasRemoteRepositoryNotFound(body(`fatal: repository ${URL} not found`) + last)).toBe(
      false,
    );
    expect(
      hasCertificateProblem(
        body(`fatal: unable to access ${URL}: SSL certificate problem: self-signed certificate`) +
          last,
      ),
    ).toBe(false);
    expect(
      hasProxyAuthenticationRequired(
        body(`fatal: unable to access ${URL}: The requested URL returned error: 407`) + last,
      ),
    ).toBe(false);
    expect(
      hasProxyAuthenticationRequired(
        body('error: RPC failed; curl 56 CONNECT tunnel failed, response 407') + last,
      ),
    ).toBe(false);
  });

  it('still lets error: RPC failed follow a progress line ended by a carriage return', () => {
    expect(
      hasProxyAuthenticationRequired(
        'remote: Compressing objects:  50% (1/2)\rerror: RPC failed; curl 56 CONNECT tunnel failed, response 407\n',
      ),
    ).toBe(true);
  });

  it('reads a line ended by CRLF', () => {
    expect(
      hasProxyAuthenticationRequired(
        `fatal: unable to access ${URL}: The requested URL returned error: 407\r\n`,
      ),
    ).toBe(true);
  });
});
