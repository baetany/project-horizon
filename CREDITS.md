# PROJECT HORIZON: Nova City, 사용한 외부 자료와 출처

비상업용 개인 프로젝트예요. 상용 게임에서 뽑아낸 모델, 텍스처, 소리는 쓰지 않았어요.
게임 이름, 도시, 인물, 차 이름과 디자인, 스토리는 모두 이 프로젝트에서 새로 만든 것이에요.

## 사람 캐릭터
- Microsoft Rocketbox Avatar Library, MIT License
  https://github.com/microsoft/Microsoft-Rocketbox
  32종을 골라 크기를 줄이고(glTF, meshopt) 애니메이션을 묶었어요. 변환 스크립트는 tools/humans
- 대화창 얼굴 초상화(assets/people/faces)는 위 캐릭터를 직접 렌더링한 것(tools/humans/portraits.mjs)

## 사진 텍스처
- ambientCG, CC0 (퍼블릭 도메인) https://ambientcg.com
  Asphalt025C, PavingStones105, PavingStones081, Plaster001, Grass004, Ground080, RoofingTiles014A,
  Facade019A, Facade006, Facade001, Facade021A
  WebP로 줄이는 스크립트는 tools/textures/build.py

## 코드 라이브러리
- three.js r187, MIT License, https://threejs.org
- n8ao 2.1.1 (화면 공간 그림자), ISC License
- postprocessing, Zlib License
- PeerJS 1.5.5 (방 코드 멀티플레이), MIT License

## 직접 만든 것
- 도시, 도로, 건물, 자동차 12종과 경찰차, 무기 모양, 나무와 야자수 잎 텍스처(캔버스로 그림), 하늘과 바다 셰이더,
  효과음과 엔진 소리(Web Audio로 합성), UI 디자인

<!-- audio:start (tools/audio/build.py writes this part) -->
## 소리와 라디오 음악

모두 사람이 직접 녹음하거나 연주한 파일이고, 자유 라이선스예요. AI로 만든 음악이나 소리는 넣지 않았어요.
위키미디어 공용(Wikimedia Commons) 파일과, Freesound 녹음을 5초씩 모은 ESC-50 데이터셋
(Karol J. Piczak, https://github.com/karolpiczak/ESC-50, 데이터셋 전체는 CC BY-NC 3.0)에서 CC0와 CC BY 녹음만 골랐고,
충격음, 문, 동전, 주사위 같은 짧은 소리는 Kenney(kenney.nl)의 CC0 효과음 묶음에서 가져왔어요.
라디오 음악은 작곡가 Kevin MacLeod(incompetech.com)의 연주곡이고 CC BY 4.0이에요. 원본과 같은 파일을
그 곡을 쓰는 공개 GitHub 저장소에서 받았고, 파일 안에 적힌 작곡가 정보로 진짜인지 확인했어요.
잘라 쓰고 음량을 맞추고 MP3로 바꿨어요(tools/audio/build.py). 원본 페이지에서 작가와 라이선스 원문을 볼 수 있어요.

### 라디오 음악

- MTA, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/CrazyMew37/grindworks_quirky_tweaks에서 (라디오 BLOCK 104.7)  
  https://incompetech.com
- Griphop, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/Three-s-A-Crowd-Games/foodtruck-sim에서 (라디오 BLOCK 104.7)  
  https://incompetech.com
- Movement Proposition, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/CrazyMew37/grindworks_quirky_tweaks에서 (라디오 BLOCK 104.7)  
  https://incompetech.com
- Basement Floor, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/CrazyMew37/grindworks_quirky_tweaks에서 (라디오 BLOCK 104.7)  
  https://incompetech.com
- Hitman, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/CrazyMew37/grindworks_quirky_tweaks에서 (라디오 BLOCK 104.7)  
  https://incompetech.com
- Disco Lounge, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/CrazyMew37/grindworks_quirky_tweaks에서 (라디오 SOUL 98.1)  
  https://incompetech.com
- Who Likes to Party, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/CrazyMew37/grindworks_quirky_tweaks에서 (라디오 SOUL 98.1)  
  https://incompetech.com
- Cold Funk, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/GBliss04/Pickle-Provisions에서 (라디오 SOUL 98.1)  
  https://incompetech.com
- Groove Grove, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/Cyberiada2024-2025/Faster-Than-Scrap에서 (라디오 SOUL 98.1)  
  https://incompetech.com
- Boogie Party, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/Three-s-A-Crowd-Games/foodtruck-sim에서 (라디오 SOUL 98.1)  
  https://incompetech.com
- Shiny Tech, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/CrazyMew37/grindworks_quirky_tweaks에서 (라디오 NEON 89 FM)  
  https://incompetech.com
- Enter the Party, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/CrazyMew37/grindworks_quirky_tweaks에서 (라디오 NEON 89 FM)  
  https://incompetech.com
- Cut and Run, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/CrazyMew37/grindworks_quirky_tweaks에서 (라디오 NEON 89 FM)  
  https://incompetech.com
- Electrodoodle, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/dorodri3/tcdriver에서 (라디오 NEON 89 FM)  
  https://incompetech.com
- Volatile Reaction, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/CrazyMew37/grindworks_quirky_tweaks에서 (라디오 NEON 89 FM)  
  https://incompetech.com
- Summon the Rawk, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/dorodri3/tcdriver에서 (라디오 COAST ROCK 101)  
  https://incompetech.com
- Hotrock, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/Urutau-Games/horse-power에서 (라디오 COAST ROCK 101)  
  https://incompetech.com
- Big Rock, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/jstinapay/Last-Delivery에서 (라디오 COAST ROCK 101)  
  https://incompetech.com
- Eighties Action, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/Three-s-A-Crowd-Games/foodtruck-sim에서 (라디오 COAST ROCK 101)  
  https://incompetech.com
- Metalmania, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/dorodri3/tcdriver에서 (라디오 COAST ROCK 101)  
  https://incompetech.com
- Latin Industries, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/CrazyMew37/grindworks_quirky_tweaks에서 (라디오 SOL 95.1)  
  https://incompetech.com
- Verano Sensual, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/Three-s-A-Crowd-Games/foodtruck-sim에서 (라디오 SOL 95.1)  
  https://incompetech.com
- Notanico Merengue, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/Three-s-A-Crowd-Games/foodtruck-sim에서 (라디오 SOL 95.1)  
  https://incompetech.com
- Arroz Con Pollo, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/Three-s-A-Crowd-Games/foodtruck-sim에서 (라디오 SOL 95.1)  
  https://incompetech.com
- Samba Isobel, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/ExpressiveIntelligence/Academical3에서 (라디오 SOL 95.1)  
  https://incompetech.com
- Airport Lounge, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/CrazyMew37/grindworks_quirky_tweaks에서 (라디오 SMOOTH 92.3)  
  https://incompetech.com
- Night on the Docks - Sax, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/dorodri3/tcdriver에서 (라디오 SMOOTH 92.3)  
  https://incompetech.com
- Rollin at 5, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/Three-s-A-Crowd-Games/foodtruck-sim에서 (라디오 SMOOTH 92.3)  
  https://incompetech.com
- Space Jazz, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/Three-s-A-Crowd-Games/foodtruck-sim에서 (라디오 SMOOTH 92.3)  
  https://incompetech.com
- On Hold for You, Kevin MacLeod (incompetech.com), CC BY 4.0, 파일은 github.com/Three-s-A-Crowd-Games/foodtruck-sim에서 (라디오 SMOOTH 92.3)  
  https://incompetech.com

### 효과음

- Gunshots 8.ogg, aradlaw, Public domain  
  https://commons.wikimedia.org/wiki/File:Gunshots_8.ogg
- Dragout - War sounds (cc0) (freesound).ogg, Dragout, CC0  
  https://commons.wikimedia.org/wiki/File:Dragout_-_War_sounds_(cc0)_(freesound).ogg
- Explosion 10.ogg, tcpp, Public domain  
  https://commons.wikimedia.org/wiki/File:Explosion_10.ogg
- Explosion-LS100155.ogg, Fg2, Public domain  
  https://commons.wikimedia.org/wiki/File:Explosion-LS100155.ogg
- Glass breaking (Gravity Sound).wav, Gravity Sound, CC BY 4.0  
  https://commons.wikimedia.org/wiki/File:Glass_breaking_(Gravity_Sound).wav
- Glass breaking 2 (Gravity Sound).wav, Gravity Sound, CC BY 4.0  
  https://commons.wikimedia.org/wiki/File:Glass_breaking_2_(Gravity_Sound).wav
- Glass breaking 3 (Gravity Sound).wav, Gravity Sound, CC BY 4.0  
  https://commons.wikimedia.org/wiki/File:Glass_breaking_3_(Gravity_Sound).wav
- Glass breaking 4 (Gravity Sound).wav, Gravity Sound, CC BY 4.0  
  https://commons.wikimedia.org/wiki/File:Glass_breaking_4_(Gravity_Sound).wav
- Cash register.ogg, 작가 이름 표기 없음, Public domain  
  https://commons.wikimedia.org/wiki/File:Cash_register.ogg
- Footstep on Gravel (Gravity Sound).mp3, Gravity Sound, CC BY 4.0  
  https://commons.wikimedia.org/wiki/File:Footstep_on_Gravel_(Gravity_Sound).mp3
- 0029 Horn, bmoreno, CC BY 3.0, ESC-50 데이터셋에서  
  https://freesound.org/people/bmoreno/sounds/145577/
- toet00.wav, WIM, CC BY 3.0, ESC-50 데이터셋에서  
  https://freesound.org/people/WIM/sounds/26176/
- horn.wav, guitarguy1985, CC0, ESC-50 데이터셋에서  
  https://freesound.org/people/guitarguy1985/sounds/54086/
- Footsteps in Factory Hall on Wood and Concrete.wav, RutgerMuller, CC0, ESC-50 데이터셋에서  
  https://freesound.org/people/RutgerMuller/sounds/155858/
- Thunder.wav, chrscrwfrd18, CC0, ESC-50 데이터셋에서  
  https://freesound.org/people/chrscrwfrd18/sounds/156993/
- Vihar4.MP3, csengeri, CC BY 3.0, ESC-50 데이터셋에서  
  https://freesound.org/people/csengeri/sounds/39443/
- thunderstorm-raw-data.flac, Erdie, CC BY 3.0, ESC-50 데이터셋에서  
  https://freesound.org/people/Erdie/sounds/24524/
- Dog Bark 4.wav, esperri, CC0, ESC-50 데이터셋에서  
  https://freesound.org/people/esperri/sounds/118964/
- Dog barking outside, magnus589, CC0, ESC-50 데이터셋에서  
  https://freesound.org/people/magnus589/sounds/184575/
- LBS_FX DOG Small Alert Bark001.wav, LittleBigSounds, CC0, ESC-50 데이터셋에서  
  https://freesound.org/people/LittleBigSounds/sounds/163459/
- Impact Sounds 묶음, Kenney, CC0 (여러 파일)  
  https://kenney.nl/assets/impact-sounds
- Rpg Audio 묶음, Kenney, CC0 (여러 파일)  
  https://kenney.nl/assets/rpg-audio
- Casino Audio 묶음, Kenney, CC0 (여러 파일)  
  https://kenney.nl/assets/casino-audio
- Interface Sounds 묶음, Kenney, CC0 (여러 파일)  
  https://kenney.nl/assets/interface-sounds

### 배경 소리(반복 재생용으로 이어 붙임)

- Rain (1).ogg, ezwa, Public domain  
  https://commons.wikimedia.org/wiki/File:Rain_(1).ogg
- Ambient sound city street Berlin 2026-05-17.oga, SchlurcherBot, CC BY-SA 4.0  
  https://commons.wikimedia.org/wiki/File:Ambient_sound_city_street_Berlin_2026-05-17.oga
- Siren.ogg, mastermesh, Public domain  
  https://commons.wikimedia.org/wiki/File:Siren.ogg
- Small Helicopter Takes Off, senorstudy, CC0, ESC-50 데이터셋에서  
  https://freesound.org/people/senorstudy/sounds/172649/
- police.wav, guitarguy1985, CC0, ESC-50 데이터셋에서  
  https://freesound.org/people/guitarguy1985/sounds/70936/
- sea.aif, ariat, CC BY 3.0, ESC-50 데이터셋에서  
  https://freesound.org/people/ariat/sounds/91359/
- 20100803.surf.seagulls.wav, dobroide, CC BY 3.0, ESC-50 데이터셋에서  
  https://freesound.org/people/dobroide/sounds/102852/
- Wren and other birds.wav, inchadney, CC BY 3.0, ESC-50 데이터셋에서  
  https://freesound.org/people/inchadney/sounds/54918/
- Birds of Tiengemeten-1.aiff, ducksingel, CC BY 3.0, ESC-50 데이터셋에서  
  https://freesound.org/people/ducksingel/sounds/155583/
- Grillons3.WAV, J - Luc, CC BY 3.0, ESC-50 데이터셋에서  
  https://freesound.org/people/J%20-%20Luc/sounds/57318/
- Evening_crickets.wav, adneonlux, CC0, ESC-50 데이터셋에서  
  https://freesound.org/people/adneonlux/sounds/195707/
- fire_medium_loop.wav, PhreaKsAccount, CC BY 3.0, ESC-50 데이터셋에서  
  https://freesound.org/people/PhreaKsAccount/sounds/46272/
- 20080322.wind.medium.wav, dobroide, CC BY 3.0, ESC-50 데이터셋에서  
  https://freesound.org/people/dobroide/sounds/51036/
- 20080322.wind.light.wav, dobroide, CC BY 3.0, ESC-50 데이터셋에서  
  https://freesound.org/people/dobroide/sounds/51035/
- engine3_idle_loop.wav, ReadeOnly, CC0, ESC-50 데이터셋에서  
  https://freesound.org/people/ReadeOnly/sounds/186940/
- Motorbike Idling.wav, lmbubec, CC0, ESC-50 데이터셋에서  
  https://freesound.org/people/lmbubec/sounds/119455/
- Diesel Truck Idling Front.wav, ibirdfilm, CC0, ESC-50 데이터셋에서  
  https://freesound.org/people/ibirdfilm/sounds/128160/

<!-- audio:end -->
