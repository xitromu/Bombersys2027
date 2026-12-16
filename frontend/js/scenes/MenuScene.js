// Главное меню: своя игра на одного или двоих, игра по сети, настройка клавиш.
// Если игрок вышел из партии по Esc, партия ждёт здесь — Esc (или кнопка) возвращает в неё.

import { FIELD_SIZE, FIELD_X, HEIGHT, textStyle } from '../layout.js';
import { addButton, drawBackdrop, drawTitle } from '../backdrop.js';
import { ACTIONS, keyLabel, loadBindings } from '../keybindings.js';
import { EnemyView } from '../enemyView.js';
import { sound } from '../audio/sound.js';
import { gameVersion } from '../version.js';

const CENTER_X = FIELD_X + FIELD_SIZE / 2;

export class MenuScene extends Phaser.Scene {
  constructor() {
    super('menu');
  }

  create() {
    const net = this.registry.get('net');
    sound.music('menu');
    drawBackdrop(this);
    drawTitle(this);

    // Немного жизни на фоне: взрыв и пара врагов.
    const boom = this.add.sprite(CENTER_X, 205, 'explosion').setAlpha(0.9);
    const replay = () => boom.setVisible(true).play('explosion');
    replay();
    this.time.addEvent({ delay: 2200, loop: true, callback: replay });
    // Зелёный спокойно озирается, красный уже «заметил» игрока.
    this.decor = [[150, 0, false], [590, 2, true]].map(([x, tier, alert]) => {
      const view = new EnemyView(this, { tier });
      view.image.setPosition(x, 205).setScale(view.image.scale * 1.4);
      return { view, alert };
    });
    this.events.once('shutdown', () => this.decor.forEach(({ view }) => view.destroy()));

    this.add.rectangle(CENTER_X, 480, 600, 420, 0x000000, 0.7).setStrokeStyle(2, 0x0000c8);
    const live = this.registry.get('liveGame');   // партия, ушедшая в меню по Esc: сервер её держит
    const start = (players) => {
      if (!net.connected) return;
      this.registry.set('liveGame', null);
      this.scene.start('game', { players });
    };
    const network = (mode) => {
      if (!net.connected) return;
      this.registry.set('liveGame', null);
      this.scene.start('net', { mode });
    };
    // Esc в меню — та же партия, что замира́ла, когда мы из неё вышли: место и счёт на месте
    const back = () => {
      this.registry.set('liveGame', null);
      net.send({ type: 'return' });
      this.scene.start('game', { ...live, resume: true });
    };
    const buttons = [
      ['1  —  играть одному', () => start(1), 28],
      ['2  —  вдвоём за одной клавиатурой', () => start(2), 28],
      ['3  —  создать игру по сети', () => network('host'), 28],
      ['4  —  присоединиться к игре по сети', () => network('join'), 28],
      ['K  —  настроить клавиши', () => this.scene.start('keys'), 28],
    ];
    if (live) buttons.unshift(['Esc  —  вернуться в игру', back, 26]);
    buttons.forEach(([label, action, size], i) => addButton(this, CENTER_X, 300 + i * 42, label, action, size));

    const keys = loadBindings();
    const describe = (set) => {
      const move = ACTIONS.slice(0, 4).map((a) => keyLabel(set[a])).join(' ');
      return `ходить: ${move}    бомба: ${keyLabel(set.bomb)}`;
    };
    const lines = [
      `Иван —  ${describe(keys[0])}`,
      `Игорь —  ${describe(keys[1])}`,
      `воскресить напарника:  Иван — ${keyLabel(keys[0].revive)},   Игорь — ${keyLabel(keys[1].revive)}`,
    ];
    // С отложенной партией кнопок на строку больше: пустую строку убираем, а про Esc говорит кнопка
    if (!live) lines.push('');
    lines.push(live ? 'P — пауза,   M — звук,   − / + — громкость'
      : 'P — пауза,   Esc — в меню,   M — звук,   − / + — громкость');
    this.add.text(CENTER_X, live ? 548 : 510, lines.join('\n'),
      textStyle(19, '#cccccc', { align: 'center', lineSpacing: 6 })).setOrigin(0.5, 0);

    const status = this.add.text(CENTER_X, 700, '', textStyle(20, '#ff6666')).setOrigin(0.5);

    // Номер версии внизу — чтобы сразу видеть, какая версия открыта (нет его — браузер показывает старую).
    const versionText = this.add.text(10, HEIGHT - 8, '', textStyle(15, '#777799')).setOrigin(0, 1);
    gameVersion.then((version) => {
      if (version && versionText.active) versionText.setText(`версия ${version}`);
    });
    const unsubscribe = net.onStatus((ok) => status.setText(ok ? '' : 'Нет связи с сервером — запущен ли он?'));
    this.events.once('shutdown', unsubscribe);

    this.input.keyboard.on('keydown', (event) => {
      const players = { Digit1: 1, Numpad1: 1, Digit2: 2, Numpad2: 2 }[event.code];
      if (players) start(players);
      const mode = { Digit3: 'host', Numpad3: 'host', Digit4: 'join', Numpad4: 'join' }[event.code];
      if (mode) network(mode);
      if (event.code === 'KeyK') this.scene.start('keys');
      if (event.code === 'Escape' && live) back();   // тот же Esc, что и кнопка: вернуться к отложенной партии
    });
  }

  update(time) {
    const angle = time / 900, clock = time / 1000;
    const looks = [[Math.cos(angle), Math.sin(angle * 0.7) * 0.6], [-1, 0.3]];
    this.decor.forEach(({ view, alert }, i) => view.paint(clock, looks[i], alert));
  }
}
