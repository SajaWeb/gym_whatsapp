#!/bin/bash
# Detiene el servicio y quita el arranque automático. No borra la sesión ni los datos.
LABEL="com.gym.whatsapp-worker"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"
echo "✔ Servicio detenido y arranque automático desactivado."
