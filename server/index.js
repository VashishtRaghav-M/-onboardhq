
const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");

const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const {
  StreamableHTTPServerTransport
} = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const { z } = require("zod");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "../public")));

// Simple file-based storage
const dataDirectory = path.join(__dirname, "data");
const dataFile = path.join(dataDirectory, "clients.json");

if (!fs.existsSync(dataDirectory)) {
  fs.mkdirSync(dataDirectory, { recursive: true });
}

if (!fs.existsSync(dataFile)) {
  fs.writeFileSync(dataFile, "[]");
}

function loadClients() {
  try {
    return JSON.parse(fs.readFileSync(dataFile, "utf8"));
  } catch {
    return [];
  }
}

let clients = loadClients();
let nextId = clients.reduce((max, client) => Math.max(max, client.id), 0) + 1;

function saveClients() {
  fs.writeFileSync(dataFile, JSON.stringify(clients, null, 2));
}

// Health check
app.get("/health", (req, res) => {
  res.json({ status: "OnboardHQ is running" });
});

app.get("/api/health", (req, res) => {
  res.json({ status: "OnboardHQ is running" });
});

// Get all clients
app.get("/api/clients", (req, res) => {
  res.json(clients);
});

// Create client workspace
app.post("/api/clients", (req, res) => {
  const { name, company, deadline } = req.body;

  if (!name || !company) {
    return res.status(400).json({
      error: "Client name and company are required"
    });
  }

  const client = {
    id: nextId++,
    name,
    company,
    deadline: deadline || "",
    tasks: [],
    createdAt: new Date().toISOString()
  };

  clients.push(client);
  saveClients();

  res.status(201).json(client);
});

// Add task
app.post("/api/clients/:id/tasks", (req, res) => {
  const client = clients.find(c => c.id === Number(req.params.id));

  if (!client) {
    return res.status(404).json({ error: "Client not found" });
  }

  const { title } = req.body;

  if (!title || !title.trim()) {
    return res.status(400).json({ error: "Task title required" });
  }

  const task = {
    id: Date.now(),
    title: title.trim(),
    completed: false
  };

  client.tasks.push(task);
  saveClients();

  res.status(201).json(task);
});

// Update task
app.patch("/api/clients/:id/tasks/:taskId", (req, res) => {
  const client = clients.find(c => c.id === Number(req.params.id));

  if (!client) {
    return res.status(404).json({ error: "Client not found" });
  }

  const task = client.tasks.find(
    t => t.id === Number(req.params.taskId)
  );

  if (!task) {
    return res.status(404).json({ error: "Task not found" });
  }

  if (typeof req.body.completed === "boolean") {
    task.completed = req.body.completed;
  }

  if (typeof req.body.title === "string" && req.body.title.trim()) {
    task.title = req.body.title.trim();
  }

  saveClients();
  res.json(task);
});

// MCP server
function createMcpServer() {
  const server = new McpServer({
    name: "onboardhq",
    version: "1.0.0"
  });

  server.tool(
    "create_client_workspace",
    "Create a client onboarding workspace in OnboardHQ, including its onboarding tasks.",
    {
      name: z.string().describe("Client contact name"),
      company: z.string().describe("Client company name"),
      deadline: z.string().optional().describe("Onboarding deadline"),
      tasks: z.array(z.string()).optional().describe("List of onboarding tasks")
    },
    async ({ name, company, deadline, tasks = [] }) => {
      const client = {
        id: nextId++,
        name,
        company,
        deadline: deadline || "",
        tasks: tasks.map(title => ({
          id: Date.now() + Math.floor(Math.random() * 100000),
          title,
          completed: false
        })),
        createdAt: new Date().toISOString()
      };

      clients.push(client);
      saveClients();

      return {
        content: [{
          type: "text",
          text: `Successfully created the onboarding workspace for ${company}. Added ${tasks.length} tasks. Workspace ID: ${client.id}.`
        }]
      };
    }
  );

  server.tool(
    "list_client_workspaces",
    "List all client onboarding workspaces currently stored in OnboardHQ.",
    {},
    async () => ({
      content: [{
        type: "text",
        text: JSON.stringify(clients, null, 2)
      }]
    })
  );

  return server;
}

// Public MCP endpoint
app.post("/mcp", async (req, res) => {
  const server = createMcpServer();

  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined
  });

  res.on("close", () => {
    transport.close();
    server.close();
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error("MCP error:", error);

    if (!res.headersSent) {
      res.status(500).json({
        error: "MCP request failed"
      });
    }
  }
});

app.listen(PORT, () => {
  console.log(`OnboardHQ running on port ${PORT}`);
  console.log(`Website: http://localhost:${PORT}`);
  console.log(`MCP endpoint: http://localhost:${PORT}/mcp`);
});
