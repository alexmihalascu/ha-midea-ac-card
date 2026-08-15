# MHL AC Card

Card de climă pentru Home Assistant, cu entitățile auxiliare configurate **explicit**.

Majoritatea cardurilor de aer condiționat ghicesc senzorii după numele entității de
climă — dacă ai `climate.aer_conditionat`, caută `sensor.aer_conditionat_power`. Dacă
senzorii tăi se numesc altfel, panourile rămân goale și nu ai ce face.

Aici dai tu entitățile. Merge cu orice schemă de denumire.

## Instalare

### HACS (recomandat)

1. HACS → Dashboard → meniul din colț → **Custom repositories**
2. Adaugă URL-ul acestui repo, categoria **Dashboard**
3. Descarcă **MHL AC Card**
4. Reîncarcă pagina (`Ctrl+F5`)

### Manual

Copiază `mhl-ac-card.js` în `config/www/mhl-ac-card/`, apoi înregistrează resursa în
Settings → Dashboards → meniul din colț → Resources:

```
/local/mhl-ac-card/mhl-ac-card.js    tip: JavaScript Module
```

> Dacă folderul `config/www` nu exista înainte, repornește Home Assistant. Calea
> `/local/` se înregistrează doar la pornire, altfel primești 404.

## Configurare

Minim — merge doar cu entitatea de climă:

```yaml
type: custom:mhl-ac-card
entity: climate.aer_conditionat
```

Complet:

```yaml
type: custom:mhl-ac-card
entity: climate.aer_conditionat
name: Aer Condiționat
area: Sufragerie
sensors:
  indoor: sensor.ac_temperatura_interior
  outdoor: sensor.ac_temperatura_exterior
  power: sensor.ac_putere
  cost_hour: sensor.cost_ac_pe_ora
  energy_total: sensor.ac_consum_total
switches:
  eco: switch.ac_eco
  turbo: switch.ac_turbo
  sleep: switch.ac_sleep
  comfort: switch.ac_comfort
  swing_v: switch.ac_swing_vertical
  swing_h: switch.ac_swing_orizontal
  display: switch.ac_display
  bip: switch.ac_bip
```

### Opțiuni

| Opțiune | Tip | Obligatoriu | Descriere |
|---|---|---|---|
| `entity` | string | **da** | Entitate din domeniul `climate` |
| `name` | string | nu | Înlocuiește numele afișat |
| `area` | string | nu | Subtitlu sub nume |
| `sensors` | obiect | nu | Senzori afișați în bara de jos |
| `switches` | obiect | nu | Butoane în rândul „Rapid" |

**`sensors`** acceptă: `indoor`, `outdoor`, `power`, `cost_hour`, `energy_total`.
Cele nedefinite sau inexistente sunt sărite, fără spații goale.

**`switches`** acceptă: `eco`, `turbo`, `sleep`, `comfort`, `swing_v`, `swing_h`,
`display`, `bip`. La fel — se afișează doar cele existente.

## Ce afișează

Modurile și vitezele de ventilator se citesc din `hvac_modes` și `fan_modes` ale
entității tale, deci apar exact opțiunile pe care aparatul le suportă. Nimic hardcodat.

Culoarea cardului urmează modul activ: albastru pe rece, portocaliu pe cald, verde pe
auto, turcoaz pe uscare. Când aparatul e pornit, iconița pulsează discret și fundalul
capătă un halou în culoarea modului.

Un click pe orice senzor din bara de jos deschide fereastra de detalii a entității.

## Compatibilitate

Merge cu orice integrare care expune un `climate` standard. Testat cu
[midea_ac_lan](https://github.com/wuwentao/midea_ac_lan).

Respectă temele Home Assistant — folosește variabilele CSS ale temei, deci arată corect
și pe luminos, și pe întunecat. Respectă `prefers-reduced-motion`.

## Licență

MIT
