#!/bin/bash
# Takes the home reader off this Mac. The key stays listed on GitHub until it
# is deleted there: Settings, Deploy keys.
launchctl bootout "gui/$(id -u)/com.homi-prices.home" 2>/dev/null
rm -f "$HOME/Library/LaunchAgents/com.homi-prices.home.plist"
rm -rf "$HOME/.homi-prices"
echo "✓ הוסר. את המפתח מוחקים ב־GitHub: Settings, Deploy keys"
