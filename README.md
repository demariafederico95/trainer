# TRAINER

**Allenamenti a intervalli su misura, anche offline.** Scegli quanto tempo hai, quali zone allenare e quanto vuoi impegnarti. TRAINER compone una sequenza da un catalogo di 279 esercizi e ti guida con un timer, una foto e istruzioni brevi.

## Modalità Focus · 7.0.1

| Durante il lavoro | Durante il recupero |
| --- | --- |
| ![Timer dello squat sumo con avanzamento della serie](docs/lavoro.png) | ![Conto alla rovescia e anteprima dell’esercizio successivo](docs/recupero.png) |

All’avvio, il timer entra in primo piano e la foto compare con una breve dissolvenza. La transizione rispetta la preferenza di sistema per il movimento ridotto e non si ripete alla ripresa.

Schermate di prova con frequenza cardiaca simulata. Nell’app la barra delle cinque zone richiede un segnale valido e una frequenza massima disponibile.

## Il primo allenamento

1. Apri **Configura** e scegli la durata. Puoi combinare più zone e livelli di impegno. Il filtro **Senza attrezzatura** include anche esercizi con parete o sedia.
2. Controlla la sequenza. Con **Nuovo mix** ottieni una proposta diversa che tiene conto dello storico.
3. Tocca **Avvia**. Focus si adatta alla rotazione del telefono. Il timer passa dal verde all’ambra negli ultimi cinque secondi di lavoro. In blu mostra il recupero e anticipa il prossimo movimento.
4. Con **Sostituisci** cambi esercizio mantenendo tempo e calorie accumulati. Le coppie destra e sinistra restano unite. Il menu **•••** mette in pausa e permette di consultare la serie, terminare o azzerare la sessione.

## Su iPhone e offline

Apri il sito dell’app in Safari e seleziona **Condividi → Aggiungi alla schermata Home**. Apri TRAINER dall’icona mentre sei online e attendi il caricamento iniziale. Per verificare la disponibilità offline, riapri l’app in modalità aereo. Lo schermo intero è disponibile nei browser compatibili.

TRAINER usa l’italiano sui dispositivi impostati in italiano e l’inglese sulle altre lingue. Preferenze e storico sono locali. La cancellazione dei dati del sito può rimuoverli.

## Sviluppo e test

Servi la cartella principale con Python 3 e apri [localhost](http://localhost:8000/). Per l’installazione offline su un altro dispositivo usa HTTPS.

```sh
python3 -m http.server 8000
```

Per eseguire i test in un secondo terminale usa Node.js 22, senza installare pacchetti.

```sh
node --test tests/trainer.test.cjs
```

- [index.html](index.html) contiene interfaccia, logica, catalogo e foto incorporate.
- [sw.js](sw.js) gestisce la cache offline. Aggiorna la versione della cache a ogni rilascio.
- [manifest.webmanifest](manifest.webmanifest) e le icone nella radice configurano l’installazione.
- [Guida tecnica](docs/LEGGIMI.txt) e [inventario delle immagini](docs/STATO-IMMAGINI.txt) documentano stime, funzioni e materiali.
- [Test funzionali](tests/trainer.test.cjs) verificano la logica con un orologio controllato.

## Uso e limiti

Le foto sono indicative. Calorie e zone cardio sono stime, prive di valore diagnostico. In assenza di un peso impostato il calcolo usa 70 kg. Per i dettagli sull’uso personale non commerciale e sui diritti dei materiali consulta le [condizioni d’uso](NOTICE.txt).
