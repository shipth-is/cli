# Command: `game ios profile import`

## Description

Imports a Mobile Provisioning Profile to your ShipThis account. The backend adds your Apple certificate, so import or create that first.

## Help Output

```help
USAGE
  $ shipthis game ios profile import FILE [-f] [-g <value>]

ARGUMENTS
  FILE  Path to a ZIP file with one .mobileprovision file (any name). It must be an App Store profile for the bundle ID
        of this game, and include your Apple Distribution Certificate

FLAGS
  -f, --force
  -g, --gameId=<value>  The ID of the game

DESCRIPTION
  Imports a Mobile Provisioning Profile to your ShipThis account. The backend adds your Apple certificate, so import or
  create that first.

EXAMPLES
  $ shipthis game ios profile import profile.zip
```