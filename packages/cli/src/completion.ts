// Shell completion, static: the commands, their second words and their options, read from the same table as help. Bash and zsh share one function (zsh through bashcompinit); fish gets its own lines.
import type { Command } from './command.js';

type Table = {
  commands: Record<string, Command>;
  aliases: Record<string, string>;
  global: string[];
  /** The short forms with a key after the group: "wilco issue KEY" is "wilco issue view KEY". */
  defaults?: Record<string, string>;
};

// The first words, the second words of each group, and the options of every command and short form.
function words({ commands, aliases, global, defaults = {} }: Table) {
  const names = [...Object.keys(commands), ...Object.keys(aliases)];
  const first = [...new Set(names.map((name) => name.split(' ')[0] ?? ''))].sort();
  const second: Record<string, string[]> = {};
  for (const name of names) {
    const [group, sub] = name.split(' ');
    if (group !== undefined && sub !== undefined) (second[group] ??= []).push(sub);
  }
  const of = (name: string) =>
    [...global, 'help', ...Object.keys(commands[name]?.options ?? {})].map(
      (option) => `--${option}`,
    );
  const options: Record<string, string[]> = Object.fromEntries([
    ...names.map((name) => [name, of(aliases[name] ?? name)]),
    // A group's short form: its words come after a key, so they are the group's own.
    ...Object.entries(defaults).map(([group, name]) => [group, of(name)]),
  ]);
  return { first, second, options };
}

const bash = (table: Table) => {
  const { first, second, options } = words(table);
  const cases = (entries: [string, string[]][]) =>
    entries.map(([name, list]) => `      "${name}") words="${list.join(' ')}" ;;`).join('\n');
  return `# wilco completion for bash. Load it in ~/.bashrc: eval "$(wilco completion bash)"
_wilco() {
  local cur=\${COMP_WORDS[COMP_CWORD]} words=""
  local first=\${COMP_WORDS[1]} second=\${COMP_WORDS[2]}
  if [[ $cur == -* ]]; then
    case "$first $second" in
${cases(Object.entries(options).filter(([name]) => name.includes(' ')))}
      *)
        case "$first" in
${cases(Object.entries(options).filter(([name]) => !name.includes(' ')))}
        esac ;;
    esac
  elif [[ $COMP_CWORD -eq 1 ]]; then
    words="${first.join(' ')}"
  elif [[ $first == completion ]]; then
    words="bash zsh fish"
  elif [[ $COMP_CWORD -eq 2 ]]; then
    case "$first" in
${cases(Object.entries(second))}
    esac
  fi
  COMPREPLY=($(compgen -W "$words" -- "$cur"))
}
complete -F _wilco wilco
`;
};

const fish = (table: Table) => {
  const { first, second, options } = words(table);
  const about = (name: string) =>
    (table.commands[table.aliases[name] ?? name]?.about ?? '').replace(/'/g, "\\'");
  const subs = Object.values(second).flat();
  return [
    '# wilco completion for fish. Keep it: wilco completion fish > ~/.config/fish/completions/wilco.fish',
    'complete -c wilco -f',
    ...first.map(
      (word) =>
        `complete -c wilco -n '__fish_use_subcommand' -a '${word}' -d '${second[word] ? `${word} commands` : about(word)}'`,
    ),
    ...Object.entries(second).flatMap(([group, list]) =>
      list.map(
        (sub) =>
          `complete -c wilco -n '__fish_seen_subcommand_from ${group}; and not __fish_seen_subcommand_from ${[...new Set(subs)].join(' ')}' -a '${sub}' -d '${about(`${group} ${sub}`)}'`,
      ),
    ),
    ...Object.entries(options).flatMap(([name, list]) => {
      const [group, sub] = name.split(' ');
      const when =
        sub !== undefined
          ? `__fish_seen_subcommand_from ${group}; and __fish_seen_subcommand_from ${sub}`
          : second[group ?? '']
            ? `__fish_seen_subcommand_from ${group}; and not __fish_seen_subcommand_from ${second[group ?? '']!.join(' ')}`
            : `__fish_seen_subcommand_from ${group}`;
      return list.map((option) => `complete -c wilco -n '${when}' -l ${option.slice(2)}`);
    }),
    "complete -c wilco -n '__fish_seen_subcommand_from completion' -a 'bash zsh fish'",
    '',
  ].join('\n');
};

// The script for `shell`, or null for a shell it does not know.
export function completion(shell: string, table: Table): string | null {
  if (shell === 'bash') return bash(table);
  if (shell === 'zsh')
    return `#compdef wilco\n# wilco completion for zsh. Load it in ~/.zshrc: eval "$(wilco completion zsh)"\n(( $+functions[compdef] )) || { autoload -Uz compinit && compinit; }\nautoload -U +X bashcompinit && bashcompinit\n${bash(table).split('\n').slice(1).join('\n')}`;
  if (shell === 'fish') return fish(table);
  return null;
}
