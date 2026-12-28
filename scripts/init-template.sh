#!/bin/sh
# Turns a fresh copy of the template into your own project: renames the Java package and the application, removes the
# template's instructions from the README, and then deletes itself and its workflow.
#
#   scripts/init-template.sh <base package> <application name>
#   scripts/init-template.sh com.acme.webshop "Web Shop"
#
# .github/workflows/init-template.yml runs this on GitHub. It changes only the working tree: format, check and commit the
# result yourself when you run it by hand (scripts/check-java.sh --fix and scripts/check-frontend.sh --fix).
set -eu
cd "$(dirname "$0")/.."

fail() {
  echo "$1" >&2
  exit 2
}

[ $# -eq 2 ] || fail 'Usage: scripts/init-template.sh <base package> <application name>'
package=$1
name=$2

# grep checks each line on its own, so refuse a second line first.
case "$package$name" in
  *'
'*) fail 'The package and the name must be a single line.' ;;
esac
printf '%s' "$package" | LC_ALL=C grep -Eqx '[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+' ||
  fail "'$package' is not a valid base package. Use at least two lowercase parts, for example com.acme.webshop."
printf '%s' "$name" | LC_ALL=C grep -Eqx '[A-Za-z][A-Za-z0-9]*([ -][A-Za-z0-9]+)*' ||
  fail "'$name' is not a valid name. Use letters, digits and single spaces or hyphens, for example Web Shop."
[ "${#name}" -le 40 ] || fail 'The name is longer than 40 characters.'
[ -z "$(git status --porcelain)" ] || fail 'Commit or stash your changes first.'

# "Web Shop" -> web-shop, web_shop, WebShop
slug=$(printf '%s' "$name" | tr 'A-Z ' 'a-z-')
database=$(printf '%s' "$slug" | tr '-' '_')
class=$(printf '%s' "$name" | perl -pe 's/(?:^|[ -])(\w)/\U$1/g')

group=${package%.*}
case $group in
  *.*) ;;
  *) group=$package ;;
esac

# SonarQube Cloud's defaults for an imported repository: organization <owner>, project key <owner>_<repository>.
repository=${GITHUB_REPOSITORY:-$(git remote get-url origin 2>/dev/null | sed -n 's|.*[:/]\([^/]*/[^/]*\)$|\1|p' | sed 's|\.git$||')}
repository=${repository:-owner/$slug}
owner=$(printf '%s' "${repository%%/*}" | tr '[:upper:]' '[:lower:]')
sonar_key=${repository%%/*}_${repository#*/}

git rm -q scripts/init-template.sh .github/workflows/init-template.yml

# Moves through a temporary directory, because the new package can lie inside the old one.
for root in backend/src/main/java backend/src/test/java; do
  mv "$root/be/superjoran/techstack" "$root/.package"
  rmdir "$root/be/superjoran" "$root/be"
  target=$root/$(printf '%s' "$package" | tr . /)
  mkdir -p "$(dirname "$target")"
  mv "$root/.package" "$target"
done

# One pass over each text file, longest match first, so that a new name is never replaced again. The workflows stay as they
# are: the token of a workflow may not change them.
git add --all
git grep --cached -Ilz -e '' -- . ':!.github/workflows' ':!.claude/skills' |
  PACKAGE=$package GROUP=$group NAME=$name SLUG=$slug DATABASE=$database CLASS=$class OWNER=$owner SONAR_KEY=$sonar_key \
    xargs -0 perl -0777 -pi -e '
      BEGIN {
        ($path = $ENV{PACKAGE}) =~ tr{.}{/};
        %new = (
          "be.superjoran.techstack"       => $ENV{PACKAGE},
          "be/superjoran/techstack"       => $path,
          "be.superjoran"                 => $ENV{GROUP},
          "TechStackApplication"          => "$ENV{CLASS}Application",
          "Java Tech Stack"               => $ENV{NAME},
          "java-tech-stack"               => $ENV{SLUG},
          "tech-stack"                    => $ENV{SLUG},
          "techstack"                     => $ENV{DATABASE},
          "SuperJoran_java-tech-template" => $ENV{SONAR_KEY},
          "java-react-tech-template"      => $ENV{SLUG},
          "superjoran"                    => $ENV{OWNER},
        );
        $old = join "|", map { quotemeta } sort { length $b <=> length $a } keys %new;
      }
      s/\n<!-- template:start -->.*?<!-- template:end -->\n//gs;
      s/($old)/$new{$1}/g;
    '

# File names with the name of the application class.
find backend/src -name '*TechStackApplication.java' | while read -r file; do
  mv "$file" "$(dirname "$file")/$(basename "$file" | sed "s/TechStack/$class/")"
done
git add --all

echo "The project is now '$name' in $package."
