# 🤖 DIRECTIVE FOR FUTURE COPILOT: ML Model Pre-training for Flood Detection

**Context:** You are operating in the Nydros Hackathon workspace. The current objective is to train a Machine Learning model (e.g., a CNN, U-Net, or Image Segmentation model) to automatically detect flooded areas from satellite imagery.

Am construit anterior un sistem automatizat bazat pe Sentinel Hub Process API care generează direct **dataset-uri împerecheate** de imagini (features + labels). 

## 1. Sistemul de generare a datelor (Data Ingestion)
Fișierul principal este `copernicus_api-main/flood_analyzer.py`. 
Acest script nu descarcă arhive `.SAFE` greoaie, ci apelează API-ul pentru a obține exact JPEGs (1024x1024) pe un Bounding Box derivat dintr-un nume de oraș.

**Cum rulezi generatorul de dataset:**
```bash
cd copernicus_api-main
# Exemplu pentru a colecta date dintr-o regiune:
python3 flood_analyzer.py --loc "Galati, Romania" --zile 15
python3 flood_analyzer.py --loc "Bucuresti, Romania" --zile 15
```

## 2. Structura Dataset-ului generat (pentru ML)
Când rulezi scriptul pe o locație, în folderul `Imagini_Inundatii_Analizate/` se vor genera 4 imagini. Așa trebuie să le parsezi în pipeline-ul tău ML (ex. PyTorch / TensorFlow):

- **X (Input Features):**
  - `<Locatie>_S1_SAR_Flood_Map.jpg` -> **Recomandat pentru detectarea pe timp de furtună/nori**. Valorile apei apar închise/albastre.
  - `<Locatie>_S2_True_Color_Optic.jpg` -> Alternativă optică RGB. (Deseori blocată de nori).
  - `<Locatie>_S2_Fals_Color_Vegetatie.jpg` -> Infraroșu, excelent pentru a antrena diferențierea dintre noroi/mlaștină și vegetație uscată.

- **Y (Ground Truth / Segmentation Mask):**
  - `<Locatie>_S2_Apa_Index_NDWI.jpg` -> Folosește această imagine ca **Masca de Segmentare**. Algoritmul din spate a colorat automat pixelii de apă intens cu `RGB [25, 76, 229]` (adică `[0.1, 0.3, 0.9]` scalat la 255) și restul pământului în nuanțe de gri. 
  - **Task pentru tine (Copilot):** Scrie o funcție Python (cu OpenCV/NumPy) care preia acest JPEG NDWI și aplică un *color thresholding* pentru a extrage o matrice binară `0` (pământ) și `1` (apă). Acesta va fi `Y`-ul pentru antrenare.

## 3. Pași Recomandați pentru Pipeline-ul ML
1. **Curare Date:** Fă o listă cu 10-15 orașe care au avut inundații recente (în Europa/Asia) și rulează `flood_analyzer.py` printr-un loop automatizat în bash/python pentru a construi un volum mare de poze (`X` si `Y`).
2. **Preprocessing:** Încarcă imaginile, taie-le în patch-uri mai mici (ex: 256x256) deoarece imaginile curent sunt 1024x1024, aplică normalizare.
3. **Arhitectură:** Un simplu U-Net în PyTorch sau o rețea de segmentare pre-antrenată (ResNet/DeepLabV3) va performa excelent. Folosește imaginile SAR (S1) ca input prioritar, deoarece acestea pot fi folosite non-stop (zi/noapte, soare/furtună).
4. **Important (Modificări Avanste):** Dacă ai nevoie de date brute float32 în loc de JPEG pentru acuratețe maximă, poți edita dict-ul `EVALSCRIPTS` din `flood_analyzer.py`, modificând formatul cerut în `"type": "image/tiff"`.

**Success la antrenare!** 🚀
