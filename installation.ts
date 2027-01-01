// The values that belong to one installation: read from installation.json, which is
// gitignored, or from installation.example.json when the tests evaluate the config.
// No Node.js import here: the Worker's generated types reach this file through the config.

export interface Installation {
  /** The custom domain that serves cv-desk, such as cv.example.com. */
  domain: string;
  /** The origins of the sites whose forms may post requests, such as https://example.com. */
  allowedOrigins: string[];
  /** Who handles the data, as the privacy note names them. */
  controllerName: string;
  /** The address the privacy note gives for questions about the data. */
  privacyContact: string;
  /** The owner's address, as Cloudflare Access reports it: the only one let into /admin. */
  adminEmail: string;
  /** Months after the last activity before a request is deleted. */
  retentionMonths: number;
  /** Optional: one email to the owner for each request. Leave it out to send none. */
  notify?: {
    /** The sender, on a domain set up for Email Sending, such as cv-desk@example.com. */
    from: string;
    /** The owner's verified address: the only one the Worker can write to. */
    to: string;
  };
}

export async function loadInstallation(mode: string | undefined): Promise<Installation> {
  const file = mode === 'test' ? './installation.example.json' : './installation.json';
  try {
    const module = (await import(file, { with: { type: 'json' } })) as { default: Installation };
    return module.default;
  } catch {
    throw new Error(`${file} is missing: copy installation.example.json and fill in your values`);
  }
}
