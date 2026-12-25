import { Injectable } from '@nestjs/common';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

/** 学员作业智能体的统一调用层，跑 ../agent_hub/hub.py 子进程。 */
const HUB_DIR = process.env.AGENT_HUB_DIR || path.resolve(process.cwd(), '..', 'agent_hub');
const HUB_PYTHON = process.env.AGENT_HUB_PYTHON || 'python';

export interface HubAgent {
  id: string;
  owner: string;
  week: string;
  name: string;
  tags: string[];
  domains: string[];
}

export interface HubInvokeResult {
  agent: string;
  ok: boolean;
  answer: string;
  meta?: Record<string, unknown>;
  error?: string;
  elapsed_ms: number;
}

@Injectable()
export class AgentRunnerService {
  list(): HubAgent[] {
    const file = path.join(HUB_DIR, 'manifest.json');
    if (!fs.existsSync(file)) return [];
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as {
      agents: Record<string, Omit<HubAgent, 'id'>>;
    };
    return Object.entries(raw.agents).map(([id, spec]) => ({ id, ...spec }));
  }

  invoke(
    agentKey: string,
    question: string,
    timeoutMs = 300_000,
    memory = '',
  ): Promise<HubInvokeResult> {
    return new Promise((resolve) => {
      const started = Date.now();
      const args = ['hub.py', agentKey, question];
      if (memory) args.push(memory);
      const child = spawn(HUB_PYTHON, args, {
        cwd: HUB_DIR,
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      });
      let out = '';
      let err = '';
      const timer = setTimeout(() => child.kill(), timeoutMs);
      child.stdout.on('data', (chunk) => (out += chunk));
      child.stderr.on('data', (chunk) => (err += chunk));
      child.on('close', () => {
        clearTimeout(timer);
        try {
          resolve(JSON.parse(out) as HubInvokeResult);
        } catch {
          resolve({
            agent: agentKey,
            ok: false,
            answer: '',
            error: (err || out).slice(-800),
            elapsed_ms: Date.now() - started,
          });
        }
      });
    });
  }
}
