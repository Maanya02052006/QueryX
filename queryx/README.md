# QueryX — Natural Language to MySQL

QueryX is a clean, ChatGPT-style Next.js workspace for talking to any local or remote MySQL database in plain English.

## Capabilities
- **Create Databases**: *"Create a new database called shop_db and switch to it"*
- **Design Tables & Seed Data**: *"Create customers and orders tables with foreign keys and insert sample rows"*
- **Edit Schema & Records**: *"Add a phone column to customers and update Alice's email"*
- **Retrieve & Export Data**: *"Show top customers by total spend"* — with inline tables, search, pagination, and CSV/JSON export
- **Direct SQL Mode**: Prefix any prompt with `/sql ` (e.g., `/sql SHOW TABLES;`) or edit any generated SQL block inline
- **Safety Controls**: Balanced mode auto-runs reads, creates, inserts, and targeted updates while pausing for 1-click confirmation on `DROP`, `TRUNCATE`, `DELETE`, or unfiltered `UPDATE`
- **Multi-Provider AI**: Supports OpenAI, Google Gemini, Anthropic Claude, local Ollama (no API key required), and custom OpenAI-compatible endpoints

## Getting Started

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Optional: Configure `.env.local`**
   Copy `.env.example` to `.env.local` if you want server-side AI API keys preloaded (or enter your key directly inside the **AI Model** modal in the app, or use local Ollama).

3. **Run the development server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

4. **Connect & Start Chatting**
   - Click **Connect MySQL** in the sidebar and enter your host (`127.0.0.1` for local), port (`3306`), username, password, and optional database name (leave blank to browse or create a new database).
   - Click **AI Model** to select your AI provider/model.
   - Start chatting in plain English, or click **Guide** in the sidebar/top bar anytime for prompt examples.
