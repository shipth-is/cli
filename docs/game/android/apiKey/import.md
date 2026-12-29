# Command: `game android apiKey import`

## Description

Imports an Android Service Account API Key to your ShipThis account for the specified game.

## Help Output

```help
USAGE
  $ shipthis game android apiKey import FILE [-f] [-g <value>]

ARGUMENTS
  FILE  Path to the service account JSON key file, or a ZIP file with privateKey.json to upload unchanged

FLAGS
  -f, --force
  -g, --gameId=<value>  The ID of the game

DESCRIPTION
  Imports an Android Service Account API Key to your ShipThis account for the specified game.

EXAMPLES
  $ shipthis game android apiKey import apiKey.zip

  $ shipthis game android apiKey import my-project-123456.json
```