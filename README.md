# Midea AC Card

Card de climă animat pentru Home Assistant, cu senzorii și butoanele auxiliare
declarate în configurație.

Alte carduri de aer condiționat ghicesc senzorii după numele entității de climă. Dacă
ai `climate.aer_conditionat`, ele caută `sensor.aer_conditionat_power`. Când senzorii
tăi se numesc altfel, panourile rămân goale și nu ai unde interveni, fiindcă numele
sunt scrise în codul cardului.

Aici dai tu entitățile.

![Captură a cardului, cu date demonstrative](screenshot.png)

## Ce afișează

Modurile, vitezele de ventilator, preseturile și oscilația se citesc din atributele
entității tale. Apar exact opțiunile pe care aparatul le suportă, nimic mai mult.

Discul de temperatură se trage cu degetul sau cu mouse-ul. Valoarea se trimite spre
aparat abia când ridici degetul, ca să nu inunzi integrarea cu comenzi în timpul
tragerii.

Cât timp aparatul funcționează, un flux de particule desenat pe canvas iese din
jaluzeaua unității. Densitatea și viteza urmăresc treapta de ventilator, iar direcția
și culoarea urmăresc modul: particulele coboară pe rece, urcă pe cald, cad ca picături
pe uscare. Jaluzeaua se înclină singură când oscilația e pornită.

Animația se oprește când aparatul e oprit, când cardul iese din ecran sau când
sistemul cere mișcare redusă.

## Instalare

### HACS

1. HACS, apoi Dashboard, apoi meniul din colț, apoi Custom repositories
2. Adaugă URL-ul acestui repo cu categoria Dashboard
3. Descarcă Midea AC Card
4. Reîncarcă pagina cu Ctrl+F5

### Manual

Copiază `midea-ac-card.js` în `config/www/midea-ac-card/`, apoi adaugă resursa din
Settings, Dashboards, meniul din colț, Resources:

```
/local/midea-ac-card/midea-ac-card.js    tip: JavaScript Module
```

Dacă folderul `config/www` nu exista înainte, repornește Home Assistant după ce îl
creezi. Calea `/local/` se înregistrează la pornirea HA, așa că altfel primești 404.

## Configurare

Minimul funcțional:

```yaml
type: custom:midea-ac-card
entity: climate.aer_conditionat
```

Cu tot ce suportă:

```yaml
type: custom:midea-ac-card
entity: climate.aer_conditionat
name: Aer Condiționat
area: Sufragerie
sensors:
  indoor: sensor.ac_temperatura_interior
  outdoor: sensor.ac_temperatura_exterior
  power: sensor.ac_putere
  energy_now: sensor.ac_consum_curent
  energy_total: sensor.ac_consum_total
  cost_hour: sensor.cost_ac_pe_ora
  cost_total: sensor.cost_ac_total
switches:
  eco: switch.ac_eco
  turbo: switch.ac_turbo
  sleep: switch.ac_sleep
  comfort: switch.ac_comfort
  breezeless: switch.ac_breezeless
  dry: switch.ac_dry
  display: switch.ac_display
  bip: switch.ac_bip
  self_clean: switch.ac_self_clean
  aux_heat: switch.ac_incalzire_aux
```

### Opțiuni

| Opțiune | Tip | Obligatoriu | Ce face |
|---|---|---|---|
| `entity` | string | da | Entitate din domeniul `climate` |
| `name` | string | nu | Înlocuiește numele afișat |
| `area` | string | nu | Subtitlu sub nume |
| `sensors` | obiect | nu | Valorile din bara de jos |
| `switches` | obiect | nu | Butoanele din secțiunea pliabilă |

Chei acceptate în `sensors`: `indoor`, `outdoor`, `power`, `energy_now`,
`energy_total`, `cost_hour`, `cost_total`.

Chei acceptate în `switches`: `eco`, `turbo`, `sleep`, `comfort`, `breezeless`, `dry`,
`display`, `bip`, `self_clean`, `aux_heat`.

Cheile pe care nu le declari, sau care indică o entitate inexistentă, sunt sărite fără
să lase spații goale. Poți declara doar ce ai.

Un click pe orice valoare din bara de jos deschide fereastra de detalii a entității
respective.

## Compatibilitate

Funcționează cu orice integrare care expune o entitate `climate` standard. Dezvoltat și
testat cu [midea_ac_lan](https://github.com/wuwentao/midea_ac_lan).

Culorile vin din variabilele CSS ale temei tale, deci cardul arată corect și pe temă
luminoasă, și pe întunecată.

## Licență

MIT
