#!/usr/bin/env bash
# Laedt den letzten Commit als neue Version nach GitHub. GitHub Pages baut daraus das spielbare Spiel.
#
# Die lokale Historie bleibt lokal, weil ihre Commits eine private E-Mail-Adresse tragen. Oeffentlich wird je Aufruf
# genau ein Commit mit demselben Dateistand unter der anonymen Adresse aus `git config publish.email`.
# artifacts/ (Testbilder, waechst mit jedem Lauf) und _legacy/ bleiben ebenfalls lokal.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

branch=oeffentlich
name=$(git config publish.name)
email=$(git config publish.email)
[[ $email == *@users.noreply.github.com ]] || { echo "publish.email muss eine Adresse von users.noreply.github.com sein"; exit 1; }
[[ -z $(git status --porcelain) ]] || { echo "Erst alles committen"; exit 1; }

tree=$(git ls-tree HEAD | awk -F'\t' '$2 != "artifacts" && $2 != "_legacy"' | git mktree)

parent=()
if git rev-parse -q --verify "refs/heads/$branch" >/dev/null; then
  parent=(-p "$branch")
fi
if [[ ${#parent[@]} -eq 0 || $(git rev-parse "$branch^{tree}") != "$tree" ]]; then
  message=${1:-$(git log -1 --format=%B)}
  # Diese Variablen gehen jeder anderen Einstellung vor
  commit=$(GIT_AUTHOR_NAME="$name" GIT_AUTHOR_EMAIL="$email" GIT_COMMITTER_NAME="$name" GIT_COMMITTER_EMAIL="$email" git commit-tree "$tree" "${parent[@]}" -m "$message")
  git update-ref "refs/heads/$branch" "$commit"
fi
# Letzte Kontrolle ueber die ganze Historie, die gleich oeffentlich wird
emails=$(git log --format='%ae%n%ce' "$branch")
if [[ -z $emails ]] || grep -qv '@users\.noreply\.github\.com$' <<<"$emails"; then echo "Private Adresse in $branch, Abbruch"; exit 1; fi
git push github "$branch:main"
