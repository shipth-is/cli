# Command: `game android apiKey import`

## Description

Imports an Android Service Account API Key to your ShipThis account for the specified game.

## Help Output

```help
USAGE
  $ shipthis game android apiKey import FILE [-f] [-g <value>]

ARGUMENTS
  FILE  Path to the JSON key file, or a ZIP containing privateKey.json at the top level

FLAGS
  -f, --force
  -g, --gameId=<value>  The ID of the game

DESCRIPTION
  Imports an Android Service Account API Key to your ShipThis account for the specified game.

EXAMPLES
  $ shipthis game android apiKey import apiKey.zip

  $ shipthis game android apiKey import my-project-123456.json
```