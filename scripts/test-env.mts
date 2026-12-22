// The gate that runs these suites exports its own settings: they stay out of the tests and of their child processes.
for (const name of Object.keys(process.env)) if (/^(TDD_|AWF_AGENT_STEP$)/.test(name)) delete process.env[name];
