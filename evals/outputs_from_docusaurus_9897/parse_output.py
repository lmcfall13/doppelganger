import json
import sys

def parse_claude_transcript(filepath):
    """
    Parses a Claude Code session JSONL transcript and extracts, for each
    tool call: the tool name, the command/input used, and the result.
    """
    # First pass: collect all tool_use blocks (by id) and all tool_result blocks (by tool_use_id)
    tool_uses = {}   # tool_use_id -> {"name": ..., "command": ...}
    tool_results = {}  # tool_use_id -> output string

    with open(filepath, 'r') as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                entry = json.loads(line)
            except json.JSONDecodeError:
                continue

            msg = entry.get("message")
            if not msg:
                continue

            content = msg.get("content")
            if not isinstance(content, list):
                continue

            for block in content:
                if not isinstance(block, dict):
                    continue

                # Assistant messages: tool_use blocks
                if block.get("type") == "tool_use":
                    tool_id = block.get("id")
                    name = block.get("name")
                    tool_input = block.get("input", {})
                    # Prefer a "command" field if present (e.g. Bash), else dump the whole input
                    command = tool_input.get("command") if "command" in tool_input else json.dumps(tool_input)
                    tool_uses[tool_id] = {"name": name, "command": command}

                # User messages: tool_result blocks
                elif block.get("type") == "tool_result":
                    tool_id = block.get("tool_use_id")
                    result_content = block.get("content")
                    # tool_result content can be a string or a list of content blocks
                    if isinstance(result_content, list):
                        text_parts = [c.get("text", "") for c in result_content if isinstance(c, dict)]
                        result_text = "\n".join(text_parts)
                    else:
                        result_text = result_content
                    tool_results[tool_id] = result_text

    # Second pass: assemble ordered list of (name, command, output)
    records = []
    for tool_id, info in tool_uses.items():
        output = tool_results.get(tool_id, "(no result found)")
        records.append({
            "tool_name": info["name"],
            "command": info["command"],
            "output": output
        })

    return records


def main():
    if len(sys.argv) != 2:
        print("Usage: python3 parse_transcript.py <path_to_jsonl>")
        sys.exit(1)

    filepath = sys.argv[1]
    records = parse_claude_transcript(filepath)

    for i, rec in enumerate(records, 1):
        print(f"--- Tool Call {i} ---")
        print(f"Tool: {rec['tool_name']}")
        print(f"Command: {rec['command']}")
        print(f"Output: {rec['output']}")
        print()


if __name__ == "__main__":
    main()