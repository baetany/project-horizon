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
