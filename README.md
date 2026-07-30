# Radar — home trainer

App locale pour Pixel / Android : compte les tours de roue via la **caméra**, convertit en **vitesse** avec la circonférence, enregistre les séances.

## Nouveautés

- Auto-calibration du seuil (8 secondes)
- Lissage RPM (instant, 3s, 5s, 10s)
- Score de qualité du tracking (barre live)
- Zones RPM + alertes (son / vibration)
- Objectif séance (durée ou distance)
- Historique enrichi (qualité moyenne + temps en zones)
- Dashboard 7 jours + comparaison dernière/précédente
- Exports CSV, JSON, TCX et FIT
- Auto-suivi ROI (cadre qui suit légèrement le marqueur)
- Persistance en **IndexedDB** (migration automatique depuis `localStorage`)

## Prérequis matériel

- Téléphone Android (Pixel) + Chrome
- Home trainer
- **Scotch blanc ou fluo** collé sur la jante / un rayon (1 marqueur = 1 tour)

## Lancer en local (PC)

```bash
npm install
npm run dev
```

### Sans terminal (double-clic)

- Double-clique `Lancer-Radar.vbs`
- Une petite page launcher s'ouvre avec:
  - bouton ouverture PC
  - URL réseau
  - QR code vers l'URL locale actuelle
- Pour arrêter: double-clique `Arreter-Radar.vbs`

Vite démarre en **HTTPS** (certificat auto-signé) et écoute sur le réseau local.

Sur le Pixel (même Wi‑Fi) :

1. Ouvre l’URL affichée du type `https://192.168.x.x:5173`
2. Accepte l’avertissement de certificat (« Avancé » → continuer)
3. Autorise la caméra

> La caméra exige un contexte sécurisé (HTTPS). `http://192.168…` ne marchera pas.

### Alternative USB (sans Wi‑Fi)

```bash
adb reverse tcp:5173 tcp:5173
```

Puis sur le Pixel : `https://localhost:5173` (ou `http://localhost:5173` selon le navigateur).

## Utilisation

1. Colle le marqueur sur la roue
2. **Réglages** → choisis la taille de roue (ou mm)
3. **Live** → Ouvrir caméra, place le cadre vert où le marqueur passe
4. Pédale lentement, puis lance **Auto-calibrer 8s** (ou ajuste le seuil à la main)
5. **Démarrer** la séance → **Stop & sauver**
6. Onglet **Data** → dashboard hebdo + exports CSV / JSON / TCX / FIT
7. Sur PC, utilise **Importer JSON(s)** pour charger d'anciennes courses exportées

Bouton **+1 tour (manuel)** pour tester sans caméra.

## Formule

`vitesse km/h = RPM × (circonférence_mm / 1000) × 60 / 1000`

Tout reste sur l’appareil (`IndexedDB`) — pas de cloud.
