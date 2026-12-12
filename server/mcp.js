
const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { z } = require("zod");

const API_URL = "http://localhost:3000";

const server = new McpServer({
  name: "onboardhq",
  version: "1.0.0"
});

server.tool(
  "create_client_workspace",
  "Create a client onboarding workspace in OnboardHQ.",
  {
    name: z.string(),
    company: z.string(),
    deadline: z.string().optional(),
    tasks: z.array(z.string()).optional()
  },
  async ({ name, company, deadline, tasks = [] }) => {
    const response = await fetch(`${API_URL}/api/clients`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, company, deadline })
    });

    if (!response.ok) {
      throw new Error("Failed to create client workspace.");
    }

    const client = await response.json();

    for (const title of tasks) {
      const taskResponse = await fetch(
        `${API_URL}/api/clients/${client.id}/tasks`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title })
        }
      );

      if (!taskResponse.ok) {
        throw new Error(`Failed to add task: ${title}`);
      }
    }

    return {
      content: [{
        type: "text",
        text: `Created ${company}'s onboarding workspace successfully. Added ${tasks.length} tasks. Workspace ID: ${client.id}.`
      }]
    };
  }
);

server.tool(
  "list_client_workspaces",
  "List all client workspaces in OnboardHQ.",
  {},
  async () => {
    const response = await fetch(`${API_URL}/api/clients`);

    if (!response.ok) {
      throw new Error("Failed to retrieve client workspaces.");
    }

    const clients = await response.json();

    return {
      content: [{
        type: "text",
        text: JSON.stringify(clients, null, 2)
      }]
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("OnboardHQ MCP connected through STDIO.");
}

main().catch(error => {
  console.error("OnboardHQ MCP error:", error);
  process.exit(1);
});
