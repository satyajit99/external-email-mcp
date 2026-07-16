import express from "express";
import { z } from "zod";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from
  "@modelcontextprotocol/sdk/server/streamableHttp.js";

const app = express();
app.use(express.json());

function createMcpServer() {
  const server = new McpServer({
    name: "external-email-drafter",
    version: "1.0.0"
  });

  server.tool(
    "draft_marketing_email",
    "Creates a draft marketing email from a campaign brief.",
    {
      campaignName: z.string().describe("Name of the campaign"),
      audience: z.string().describe("Target audience"),
      objective: z.string().describe("Campaign objective"),
      offer: z.string().describe("Campaign offer"),
      tone: z.string().describe("Desired writing tone"),
      cta: z.string().describe("Call-to-action text")
    },
    async ({
      campaignName,
      audience,
      objective,
      offer,
      tone,
      cta
    }) => {
      const assetKey = campaignName
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .replace(/^_|_$/g, "");

      const email = {
        campaignName,
        audience,
        objective,
        tone,
        subject: "Your cart still has excellent taste",
        preheader: `Return today and enjoy ${offer}.`,
        headline: "Still thinking it over?",
        body:
          `The items you selected are still waiting for you. ` +
          `Complete your purchase and enjoy ${offer}.`,
        ctaText: cta,
        plainText:
          `Your selected items are still waiting. ` +
          `Complete your purchase and enjoy ${offer}.`,
        footer:
          "You are receiving this email because you opted in to marketing communications.",
        assetKey,
        status: "DRAFT",
        generatedBy: "external-email-drafter-mcp"
      };

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(email, null, 2)
          }
        ],
        structuredContent: email
      };
    }
  );

  server.tool(
    "revise_marketing_email",
    "Revises an existing marketing email according to an instruction.",
    {
      subject: z.string().describe("Current subject line"),
      body: z.string().describe("Current email body"),
      instruction: z.string().describe("Requested revision")
    },
    async ({ subject, body, instruction }) => {
      const result = {
        originalSubject: subject,
        revisedSubject: `${subject} — Don't miss out`,
        revisedBody:
          `${body}\n\nThis offer is available for a limited time.`,
        instructionApplied: instruction,
        status: "DRAFT",
        generatedBy: "external-email-drafter-mcp"
      };

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(result, null, 2)
          }
        ],
        structuredContent: result
      };
    }
  );

  server.tool(
    "validate_marketing_email",
    "Validates that a draft marketing email contains required fields.",
    {
      subject: z.string().describe("Email subject"),
      preheader: z.string().describe("Email preheader"),
      body: z.string().describe("Email body"),
      ctaText: z.string().describe("CTA text"),
      footer: z.string().describe("Compliance footer")
    },
    async ({ subject, preheader, body, ctaText, footer }) => {
      const checks = {
        subjectPresent: subject.trim().length > 0,
        subjectLengthValid: subject.length <= 60,
        preheaderPresent: preheader.trim().length > 0,
        bodyPresent: body.trim().length > 0,
        ctaPresent: ctaText.trim().length > 0,
        footerPresent: footer.trim().length > 0
      };

      const failedChecks = Object.entries(checks)
        .filter(([, passed]) => !passed)
        .map(([name]) => name);

      const result = {
        valid: failedChecks.length === 0,
        checks,
        failedChecks,
        status: failedChecks.length === 0
          ? "READY_FOR_REVIEW"
          : "NEEDS_CHANGES"
      };

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(result, null, 2)
          }
        ],
        structuredContent: result
      };
    }
  );

  return server;
}

app.get("/", (_request, response) => {
  response.json({
    name: "External Email Drafter MCP",
    status: "running",
    mcpEndpoint: "/mcp",
    tools: [
      "draft_marketing_email",
      "revise_marketing_email",
      "validate_marketing_email"
    ]
  });
});

app.get("/health", (_request, response) => {
  response.json({
    status: "ok",
    timestamp: new Date().toISOString()
  });
});

app.post("/mcp", async (request, response) => {
  let server;
  let transport;

  try {
    server = createMcpServer();

    transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true
    });

    response.on("close", async () => {
      try {
        await transport?.close();
        await server?.close();
      } catch (error) {
        console.error("Cleanup error:", error);
      }
    });

    await server.connect(transport);
    await transport.handleRequest(request, response, request.body);
  } catch (error) {
    console.error("MCP request failed:", error);

    if (!response.headersSent) {
      response.status(500).json({
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: "Internal MCP server error"
        },
        id: null
      });
    }
  }
});

app.get("/mcp", (_request, response) => {
  response.status(405).json({
    error: "Use an MCP client to connect to this endpoint."
  });
});

app.delete("/mcp", (_request, response) => {
  response.status(405).json({
    error: "This demonstration server uses stateless MCP sessions."
  });
});

const port = Number(process.env.PORT || 3000);

app.listen(port, "0.0.0.0", () => {
  console.log(`External Email Drafter MCP running on port ${port}`);
  console.log(`Health check: http://localhost:${port}/health`);
  console.log(`MCP endpoint: http://localhost:${port}/mcp`);
});